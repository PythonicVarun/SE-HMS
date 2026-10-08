CREATE TABLE "login_attempts" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER,
    "email" TEXT,
    "success" BOOLEAN NOT NULL,
    "failure_reason" TEXT,
    "ip_address" INET,
    "user_agent" TEXT,
    "attempted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "login_attempts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "idx_login_attempts_user_time" ON "login_attempts"("user_id", "attempted_at");
CREATE INDEX "idx_login_attempts_time" ON "login_attempts"("attempted_at");

ALTER TABLE "login_attempts" ADD CONSTRAINT "fk_login_attempt_user"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
