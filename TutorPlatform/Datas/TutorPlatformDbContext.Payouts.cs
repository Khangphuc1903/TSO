using Microsoft.EntityFrameworkCore;
using TutorPlatform.Model;

namespace TutorPlatform.Datas;

public partial class TutorPlatformDbContext
{
    private const string PostgresPayoutScript = "Database/1_supabase_postgres_payout_migration.sql";
    private const string SqlServerPayoutScript = "Database/2_mssql_local_payout_migration.sql";

    private static void ConfigurePayouts(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Booking>(entity =>
        {
            entity.Property(e => e.SeriesId).HasMaxLength(64);
            entity.HasIndex(e => e.SeriesId, "IX_Bookings_SeriesId").HasFilter("[SeriesId] IS NOT NULL");
        });

        modelBuilder.Entity<TutorWithdrawalRequest>(entity =>
        {
            // Mọi lần đổi trạng thái đều kèm điều kiện trạng thái cũ, nên hai tiến trình cùng xử lý
            // một lệnh rút thì chỉ một bên ghi được (không duyệt hai lần, không báo thành công hai lần).
            entity.Property(e => e.Status).IsConcurrencyToken();

            entity.Property(e => e.DisbursementMode).HasMaxLength(30);
            entity.Property(e => e.PayOsPayoutId).HasMaxLength(100);
            entity.Property(e => e.PayOsTransactionState).HasMaxLength(30);
            entity.Property(e => e.BankReferenceId).HasMaxLength(100);
            entity.Property(e => e.VerifiedAccountName).HasMaxLength(150);
            entity.Property(e => e.IdempotencyKey).HasMaxLength(100);
            entity.Property(e => e.DisbursementError).HasMaxLength(500);
            entity.Property(e => e.SubmittedToBankAt).HasColumnType("datetime2");
            entity.HasIndex(e => e.IdempotencyKey, "UX_TutorWithdrawalRequests_IdempotencyKey")
                .IsUnique()
                .HasFilter("[IdempotencyKey] IS NOT NULL");
            entity.HasIndex(e => e.Status, "IX_TutorWithdrawalRequests_Status");
        });
    }

    /// <summary>
    /// Chạy file SQL trong TutorPlatform/Database để thêm bảng, cột và cấu hình còn thiếu cho ký quỹ theo tháng
    /// và chi hộ payOS. Dùng chung file với bản chạy tay nên hai cách luôn cho cùng một schema.
    /// </summary>
    public async Task EnsurePayoutSchemaAsync(CancellationToken cancellationToken = default)
    {
        string script;
        if (Database.IsSqlServer())
            script = SqlServerPayoutScript;
        else if (Database.IsNpgsql())
            script = PostgresPayoutScript;
        else
            return;

        await using var stream = typeof(TutorPlatformDbContext).Assembly.GetManifestResourceStream(script)
            ?? throw new InvalidOperationException($"Thiếu file nhúng {script}.");
        using var reader = new StreamReader(stream);
        var sql = await reader.ReadToEndAsync(cancellationToken);

        await Database.OpenConnectionAsync(cancellationToken);
        try
        {
            // Không dùng ExecuteSqlRaw vì EF coi dấu { } trong script là tham số.
            await using var command = Database.GetDbConnection().CreateCommand();
            command.CommandText = sql;
            command.CommandTimeout = 60;
            await command.ExecuteNonQueryAsync(cancellationToken);
        }
        finally
        {
            await Database.CloseConnectionAsync();
        }
    }
}
