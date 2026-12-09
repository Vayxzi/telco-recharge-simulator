package com.telco.recharge.repository;

import com.telco.recharge.domain.RateTariff;
import com.telco.recharge.domain.TransactionType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.util.List;

@Repository
public class RateTariffRepository {

    private static final RowMapper<RateTariff> ROW_MAPPER = (rs, rowNum) -> new RateTariff(
            rs.getLong("id"),
            TransactionType.valueOf(rs.getString("transaction_type")),
            rs.getString("unit_label"),
            rs.getBigDecimal("cost_usd"),
            rs.getInt("active") == 1);

    private final JdbcTemplate jdbcTemplate;

    public RateTariffRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public RateTariff findByTransactionType(TransactionType transactionType) {
        List<RateTariff> found = jdbcTemplate.query(
                "SELECT id, transaction_type, unit_label, cost_usd, active FROM rate_tariffs "
                        + "WHERE transaction_type = ? AND active = 1",
                ROW_MAPPER, transactionType.name());
        return found.isEmpty() ? null : found.getFirst();
    }

    public List<RateTariff> findAll() {
        return jdbcTemplate.query(
                "SELECT id, transaction_type, unit_label, cost_usd, active FROM rate_tariffs ORDER BY id",
                ROW_MAPPER);
    }

    public int insert(TransactionType transactionType, String unitLabel, BigDecimal costUsd, boolean active) {
        return jdbcTemplate.update(
                "INSERT INTO rate_tariffs (transaction_type, unit_label, cost_usd, active) VALUES (?, ?, ?, ?)",
                transactionType.name(), unitLabel, costUsd, active ? 1 : 0);
    }
}