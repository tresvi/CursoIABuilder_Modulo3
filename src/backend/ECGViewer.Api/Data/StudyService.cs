using Microsoft.EntityFrameworkCore;

namespace ECGViewer.Api.Data;

public sealed record StudySummary(int Id, string Name, DateTime UpdatedAtUtc);

/// <summary>
/// Persistencia de estudios. La aplicación es de libre acceso: no hay usuarios, los estudios
/// se guardan y consultan de forma global (RF-15).
/// </summary>
public sealed class StudyService(AppDbContext db)
{
    public async Task<List<StudySummary>> ListAsync(CancellationToken ct = default) =>
        await db.Studies
            .OrderByDescending(s => s.UpdatedAtUtc)
            .Select(s => new StudySummary(s.Id, s.Name, s.UpdatedAtUtc))
            .ToListAsync(ct);

    public async Task<Study?> GetAsync(int studyId, CancellationToken ct = default) =>
        await db.Studies.SingleOrDefaultAsync(s => s.Id == studyId, ct);

    public async Task<Study> SaveAsync(string name, string payloadJson, CancellationToken ct = default)
    {
        var study = new Study
        {
            Name = string.IsNullOrWhiteSpace(name) ? "Estudio sin nombre" : name.Trim(),
            PayloadJson = payloadJson,
            UpdatedAtUtc = DateTime.UtcNow
        };
        db.Studies.Add(study);
        await db.SaveChangesAsync(ct);
        return study;
    }

    /// <summary>Devuelve false si el estudio no existe.</summary>
    public async Task<bool> DeleteAsync(int studyId, CancellationToken ct = default)
    {
        var study = await db.Studies.SingleOrDefaultAsync(s => s.Id == studyId, ct);
        if (study is null)
            return false;
        db.Studies.Remove(study);
        await db.SaveChangesAsync(ct);
        return true;
    }
}
