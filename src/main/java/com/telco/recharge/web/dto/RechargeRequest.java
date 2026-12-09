package com.telco.recharge.web.dto;

import com.telco.recharge.domain.RechargeType;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

import java.math.BigDecimal;

/**
 * @param rechargeType kind of credit to apply
 * @param amountInput  USD amount, megabytes or gigabytes depending on {@code rechargeType}
 */
public record RechargeRequest(
        @NotNull(message = "rechargeType is required") RechargeType rechargeType,
        @NotNull(message = "amountInput is required")
        @Positive(message = "amountInput must be greater than zero") BigDecimal amountInput) {
}