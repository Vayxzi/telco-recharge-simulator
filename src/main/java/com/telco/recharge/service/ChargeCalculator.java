package com.telco.recharge.service;

import com.telco.recharge.domain.RateTariff;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;

/** Prices a quantity of billable units with the tariff of the requested transaction. */
@Component
public class ChargeCalculator {

    public BigDecimal charge(RateTariff tariff, BigDecimal quantity) {
        if (tariff == null || tariff.costUsd() == null || quantity == null) {
            throw new IllegalArgumentException("Tariff and quantity must not be null");
        }
        return tariff.costUsd()
                .multiply(quantity)
                .setScale(2, RoundingMode.HALF_UP);
    }
}