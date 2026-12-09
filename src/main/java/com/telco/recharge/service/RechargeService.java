package com.telco.recharge.service;

import com.telco.recharge.domain.LineBalance;
import com.telco.recharge.domain.PhoneLine;
import com.telco.recharge.domain.RechargeResult;
import com.telco.recharge.domain.RechargeType;
import com.telco.recharge.repository.LineBalanceRepository;
import com.telco.recharge.repository.PhoneLineRepository;
import com.telco.recharge.repository.RechargeOperationRepository;
import com.telco.recharge.support.Timestamps;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * Applies balance and data recharges to a phone line.
 *
 * <p>Unit rules: {@code BALANCE_USD} credits US dollars, {@code DATA_MB} credits megabytes and
 * {@code DATA_GB} credits gigabytes expressed in megabytes using the gigabyte definition of
 * 1 GB = 1024 MB.</p>
 */
@Service
public class RechargeService {

    private static final BigDecimal MB_PER_GB = BigDecimal.valueOf(1024);

    private final PhoneLineRepository lines;
    private final LineBalanceRepository balances;
    private final RechargeOperationRepository operations;

    public RechargeService(PhoneLineRepository lines,
                           LineBalanceRepository balances,
                           RechargeOperationRepository operations) {
        this.lines = lines;
        this.balances = balances;
        this.operations = operations;
    }

    public RechargeResult recharge(String msisdn, RechargeType rechargeType, BigDecimal amountInput) {
        PhoneLine line = lines.findByMsisdn(msisdn)
                .orElseThrow(() -> new LineNotFoundException(msisdn));
        LineBalance balance = balances.findByPhoneLineId(line.id())
                .orElseThrow(() -> new BalanceNotFoundException(msisdn));

        BigDecimal convertedUsd = null;
        BigDecimal convertedMb = null;
        BigDecimal newBalanceUsd = balance.balanceUsd();
        long newDataMb = balance.dataMb();

        switch (rechargeType) {
            case BALANCE_USD -> {
                convertedUsd = amountInput.setScale(2, RoundingMode.HALF_UP);
                newBalanceUsd = balance.balanceUsd()
                        .add(convertedUsd)
                        .setScale(2, RoundingMode.HALF_UP);
            }
            case DATA_MB -> {
                convertedMb = amountInput;
                newDataMb = balance.dataMb() + amountInput.longValue();
            }
            case DATA_GB -> {
                convertedMb = amountInput.multiply(MB_PER_GB);
                newDataMb = balance.dataMb() + convertedMb.longValue();
            }
        }

        balances.updateBalance(line.id(), newBalanceUsd, newDataMb);

        long operationId = operations.insert(line.id(), rechargeType, amountInput, convertedUsd, convertedMb);

        return new RechargeResult(
                operationId,
                line.msisdn(),
                rechargeType,
                amountInput,
                convertedUsd,
                convertedMb,
                newBalanceUsd,
                newDataMb,
                Timestamps.parse(Timestamps.now()));
    }
}