package com.telco.recharge.config;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import javax.sql.DataSource;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * Builds the pooled {@link DataSource} that points to the SQLite file, creating the
 * directory that holds it when the volume or the working folder is empty.
 */
@Configuration(proxyBeanMethods = false)
public class SqliteDataSourceConfig {

    private static final Logger log = LoggerFactory.getLogger(SqliteDataSourceConfig.class);

    @Bean
    DataSource dataSource(TelcoDatabaseProperties properties) throws IOException {
        Path databaseFile = Path.of(properties.path()).toAbsolutePath().normalize();
        if (databaseFile.getParent() != null) {
            Files.createDirectories(databaseFile.getParent());
        }

        HikariConfig config = new HikariConfig();
        config.setPoolName("telco-sqlite-pool");
        config.setJdbcUrl("jdbc:sqlite:" + databaseFile + "?journal_mode=WAL&busy_timeout=5000&foreign_keys=ON");
        config.setDriverClassName("org.sqlite.JDBC");
        config.setMaximumPoolSize(properties.poolSize());
        config.setMinimumIdle(1);
        config.setConnectionInitSql("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");

        log.info("Using SQLite database file {}", databaseFile);
        return new HikariDataSource(config);
    }
}