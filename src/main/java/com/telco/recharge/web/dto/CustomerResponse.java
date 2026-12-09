package com.telco.recharge.web.dto;

import com.telco.recharge.domain.Customer;
import com.telco.recharge.domain.CustomerProfile;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

public record CustomerResponse(
        long id,
        String fullName,
        String documentNumber,
        String email,
        String status,
        Instant createdAt,
        List<LineDto> lines) {

    public record LineDto(
            long id,
            String msisdn,
            String lineStatus,
            boolean primary,
            Instant activatedAt,
            BalanceDto balance) {
    }

    public record BalanceDto(
            BigDecimal balanceUsd,
            long dataMb,
            Instant updatedAt) {
    }

    public static CustomerResponse from(CustomerProfile profile) {
        Customer customer = profile.customer();
        List<LineDto> lineDtos = profile.lines().stream()
                .map(view -> new LineDto(
                        view.line().id(),
                        view.line().msisdn(),
                        view.line().lineStatus().name(),
                        view.line().primary(),
                        view.line().activatedAt(),
                        view.balance() == null ? null : new BalanceDto(
                                view.balance().balanceUsd(),
                                view.balance().dataMb(),
                                view.balance().updatedAt())))
                .toList();
        return new CustomerResponse(
                customer.id(),
                customer.fullName(),
                customer.documentNumber(),
                customer.email(),
                customer.status().name(),
                customer.createdAt(),
                lineDtos);
    }
}