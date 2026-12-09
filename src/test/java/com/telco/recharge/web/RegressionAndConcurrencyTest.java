package com.telco.recharge.web;

import com.telco.recharge.AbstractApiIntegrationTest;
import com.telco.recharge.web.dto.CustomerResponse;
import com.telco.recharge.web.dto.RechargeResponse;
import com.telco.recharge.web.dto.SimulationResponse;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.client.HttpClientErrorException;

import java.math.BigDecimal;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class RegressionAndConcurrencyTest extends AbstractApiIntegrationTest {

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        useFreshDatabase(registry, "regression");
    }

    @Test
    void includesLineWithoutBalanceRecordInCustomerProfile() {
        // Customer 2 (Carlos Mejia) owns line 50370005555 without a row in line_balances
        CustomerResponse customer = get("/api/customers/2", CustomerResponse.class);

        assertThat(customer.lines())
                .anySatisfy(line -> {
                    assertThat(line.msisdn()).isEqualTo("50370005555");
                    assertThat(line.balance()).isNull();
                });
    }

    @Test
    void convertsGbToMbUsing1024AndUsesActiveCallTariff() {
        RechargeResponse gbRecharge = post(
                "/api/lines/50370001111/recharges",
                Map.of("rechargeType", "DATA_GB", "amountInput", 2),
                RechargeResponse.class);

        assertThat(gbRecharge.convertedMb()).isEqualByComparingTo("2048");

        // Active CALL_MIN tariff is 0.15 USD/min (inactive row is 0.50 USD/min)
        SimulationResponse call = post(
                "/api/lines/50370001111/transactions/simulate",
                Map.of("transactionType", "CALL_MIN", "quantity", 3),
                SimulationResponse.class);

        assertThat(call.status()).isEqualTo("COMPLETED");
        assertThat(call.chargedUsd()).isEqualByComparingTo("0.45");
    }

    @Test
    void recordsRejectedSimulationWhenBalanceIsInsufficient() {
        int historyBefore = get("/api/lines/50370003333/transactions", Object[].class).length;

        // Line 50370003333 has 0.75 USD; 6 minutes at 0.15 = 0.90 USD -> REJECTED
        SimulationResponse rejected = post(
                "/api/lines/50370003333/transactions/simulate",
                Map.of("transactionType", "CALL_MIN", "quantity", 6),
                SimulationResponse.class);

        assertThat(rejected.status()).isEqualTo("REJECTED");
        assertThat(rejected.failureReason()).isEqualTo("INSUFFICIENT_BALANCE");
        assertThat(rejected.transactionId()).isPositive();
        assertThat(rejected.chargedUsd()).isEqualByComparingTo("0.00");

        Object[] historyAfter = get("/api/lines/50370003333/transactions", Object[].class);
        assertThat(historyAfter).hasSize(historyBefore + 1);
    }

    @Test
    void rejectsNonPositiveAmountsAndInactiveLineOrBlockedCustomer() {
        assertThatThrownBy(() -> post(
                "/api/lines/50370001111/recharges",
                Map.of("rechargeType", "BALANCE_USD", "amountInput", 0),
                RechargeResponse.class))
                .isInstanceOf(HttpClientErrorException.class)
                .satisfies(ex -> assertThat(((HttpClientErrorException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.BAD_REQUEST));

        // 50370002222 is SUSPENDED
        assertThatThrownBy(() -> post(
                "/api/lines/50370002222/recharges",
                Map.of("rechargeType", "BALANCE_USD", "amountInput", 5),
                RechargeResponse.class))
                .isInstanceOf(HttpClientErrorException.class)
                .satisfies(ex -> assertThat(((HttpClientErrorException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.CONFLICT));

        // 50370004444 belongs to BLOCKED customer Lucia Pineda
        assertThatThrownBy(() -> post(
                "/api/lines/50370004444/transactions/simulate",
                Map.of("transactionType", "SMS", "quantity", 1),
                SimulationResponse.class))
                .isInstanceOf(HttpClientErrorException.class)
                .satisfies(ex -> assertThat(((HttpClientErrorException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.CONFLICT));
    }

    @Test
    void avoidsLostUpdatesUnderConcurrentRecharges() throws Exception {
        CustomerResponse initial = get("/api/customers?msisdn=50370001111", CustomerResponse.class);
        BigDecimal startBalance = initial.lines().stream()
                .filter(l -> l.msisdn().equals("50370001111"))
                .findFirst()
                .orElseThrow()
                .balance()
                .balanceUsd();

        int threads = 8;
        BigDecimal rechargeEach = new BigDecimal("1.00");
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        try {
            Callable<RechargeResponse> task = () -> post(
                    "/api/lines/50370001111/recharges",
                    Map.of("rechargeType", "BALANCE_USD", "amountInput", rechargeEach),
                    RechargeResponse.class);
            var futures = pool.invokeAll(java.util.Collections.nCopies(threads, task));
            for (Future<RechargeResponse> future : futures) {
                assertThat(future.get().operationId()).isPositive();
            }
        } finally {
            pool.shutdown();
        }

        CustomerResponse after = get("/api/customers?msisdn=50370001111", CustomerResponse.class);
        BigDecimal expected = startBalance.add(rechargeEach.multiply(BigDecimal.valueOf(threads)));
        BigDecimal actual = after.lines().stream()
                .filter(l -> l.msisdn().equals("50370001111"))
                .findFirst()
                .orElseThrow()
                .balance()
                .balanceUsd();

        assertThat(actual).isEqualByComparingTo(expected);
    }
}