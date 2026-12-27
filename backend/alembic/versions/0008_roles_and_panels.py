"""roles_and_panels"""

import sqlalchemy as sa
from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None

DECISIONS = "status IN ('pending','approved','rejected')"
WITH_PHOTO = "status IN ('pending','approved','rejected','needs_photo')"


def reviewer_columns(table: str) -> None:
    op.add_column(table, sa.Column("reviewed_by", sa.Uuid()))
    op.add_column(table, sa.Column("reviewed_at", sa.DateTime(timezone=True)))
    op.create_foreign_key(
        op.f(f"fk_{table}_reviewed_by"),
        table,
        "users",
        ["reviewed_by"],
        ["id"],
        ondelete="SET NULL",
    )


def upgrade() -> None:
    op.add_column("users", sa.Column("paused_at", sa.DateTime(timezone=True)))
    op.add_column(
        "schemes", sa.Column("shown", sa.Boolean(), server_default=sa.true(), nullable=False)
    )

    op.drop_constraint(op.f("ck_farmer_reports_status"), "farmer_reports", type_="check")
    op.alter_column("farmer_reports", "status", type_=sa.String(length=16))
    op.create_check_constraint(op.f("ck_farmer_reports_status"), "farmer_reports", WITH_PHOTO)
    op.add_column("farmer_reports", sa.Column("review_note", sa.String(length=200)))

    # Each row is now decided on its own. Until today a decision was for the whole report.
    rows = "official_pest_report_rows"
    op.add_column(
        rows, sa.Column("status", sa.String(length=10), server_default="pending", nullable=False)
    )
    op.create_check_constraint(op.f(f"ck_{rows}_status"), rows, DECISIONS)
    reviewer_columns(rows)
    op.execute(
        f"UPDATE {rows} r SET status = p.status, reviewed_by = p.reviewed_by, "
        "reviewed_at = p.reviewed_at FROM official_pest_reports p WHERE p.id = r.report_id"
    )

    op.create_table(
        "rule_reviews",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("rule_id", sa.String(length=120), nullable=False),
        sa.Column("rule_version", sa.String(length=40), nullable=False),
        sa.Column("decision", sa.String(length=16), nullable=False),
        sa.Column("comment", sa.String(length=500)),
        sa.Column("reviewed_by", sa.Uuid()),
        sa.Column(
            "reviewed_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "decision IN ('confirmed','needs_change')", name=op.f("ck_rule_reviews_decision")
        ),
        sa.ForeignKeyConstraint(
            ["reviewed_by"],
            ["users.id"],
            name=op.f("fk_rule_reviews_reviewed_by"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_rule_reviews")),
    )
    op.create_index("ix_rule_reviews_rule", "rule_reviews", ["rule_id", "rule_version"])

    op.create_table(
        "system_switches",
        sa.Column("name", sa.String(length=40), nullable=False),
        sa.Column("is_on", sa.Boolean(), nullable=False),
        sa.Column("changed_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("name", name=op.f("pk_system_switches")),
    )

    op.create_table(
        "job_requests",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("job", sa.String(length=64), nullable=False),
        sa.Column(
            "requested_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("started_at", sa.DateTime(timezone=True)),
        sa.Column("finished_at", sa.DateTime(timezone=True)),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_job_requests")),
    )
    op.create_index(
        "uq_job_requests_open",
        "job_requests",
        ["job"],
        unique=True,
        postgresql_where=sa.text("finished_at IS NULL"),
    )

    # Finds the last runs of one job without reading its whole history.
    op.drop_index(op.f("ix_job_runs_job"), table_name="job_runs")
    op.create_index("ix_job_runs_job_id", "job_runs", ["job", "id"])

    op.add_column("audit_log", sa.Column("actor_role", sa.String(length=16)))
    op.execute(
        "CREATE FUNCTION audit_log_is_final() RETURNS trigger LANGUAGE plpgsql AS "
        "$$ BEGIN RAISE EXCEPTION 'audit_log entries cannot be changed or deleted'; END $$"
    )
    op.execute(
        "CREATE TRIGGER audit_log_no_change BEFORE UPDATE OR DELETE ON audit_log "
        "FOR EACH ROW EXECUTE FUNCTION audit_log_is_final()"
    )
    op.execute(
        "CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON audit_log "
        "FOR EACH STATEMENT EXECUTE FUNCTION audit_log_is_final()"
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER audit_log_no_truncate ON audit_log")
    op.execute("DROP TRIGGER audit_log_no_change ON audit_log")
    op.execute("DROP FUNCTION audit_log_is_final()")
    op.drop_column("audit_log", "actor_role")
    op.drop_index("ix_job_runs_job_id", table_name="job_runs")
    op.create_index(op.f("ix_job_runs_job"), "job_runs", ["job"])
    op.drop_table("job_requests")
    op.drop_table("system_switches")
    op.drop_table("rule_reviews")
    for column in ("reviewed_at", "reviewed_by", "status"):
        op.drop_column("official_pest_report_rows", column)
    op.drop_column("farmer_reports", "review_note")
    op.drop_constraint(op.f("ck_farmer_reports_status"), "farmer_reports", type_="check")
    op.execute("UPDATE farmer_reports SET status = 'pending' WHERE status = 'needs_photo'")
    op.alter_column("farmer_reports", "status", type_=sa.String(length=10))
    op.create_check_constraint(op.f("ck_farmer_reports_status"), "farmer_reports", DECISIONS)
    op.drop_column("schemes", "shown")
    op.drop_column("users", "paused_at")
