-- Apply once to the Rental CRM database before deploying the updated WAR.
-- Empty tables use the dashboard's per-agent defaults and automatic team totals.
CREATE TABLE app_config (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    superadmin_id VARCHAR(128) NOT NULL,
    config_key VARCHAR(64) NOT NULL,
    config_value VARCHAR(512) NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY company_config_idx (superadmin_id, config_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE agent_targets (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    superadmin_id VARCHAR(128) NOT NULL,
    agent_pseudo VARCHAR(128) NOT NULL,
    `month` VARCHAR(7) NOT NULL DEFAULT 'default',
    daily INT NOT NULL DEFAULT 12000,
    weekly INT NOT NULL DEFAULT 72000,
    biweekly INT NOT NULL DEFAULT 144000,
    monthly INT NOT NULL DEFAULT 288000,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY agent_month_idx (superadmin_id, agent_pseudo, `month`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
