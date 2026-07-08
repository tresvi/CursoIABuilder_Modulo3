using Microsoft.EntityFrameworkCore;

namespace ECGViewer.Api.Data;

public sealed record StudySummary(int Id, string Name, DateTime UpdatedAtUtc);

/// <summary>
/// Persistencia de estudios con aislamiento por usuario: toda lectura/escritura/borrado se
/// filtra por el userId dueño, de modo que un usuario nunca accede a estudios de otro (RF-17,
/// AC-20). Los métodos que reciben un id devuelven null cuando el estudio no pertenece al
/// usuario, indistinguible de "no existe".
/// </summary>
public sealed class StudyService(AppDbContext db)
{
    public async Task<List<StudySummary>> ListAsync(int userId, CancellationToken ct = default) =>
        await db.Studies
            .Where(s => s.UserId == userId)
            .OrderByDescending(s => s.UpdatedAtUtc)
            .Select(s => new StudySummary(s.Id, s.Name, s.UpdatedAtUtc))
            .ToListAsync(ct);

    public async Task<Study?> GetAsync(int userId, int studyId, CancellationToken ct = default) =>
        await db.Studies.SingleOrDefaultAsync(s => s.Id == studyId && s.UserId == userId, ct);

    public async Task<Study> SaveAsync(int userId, string name, string payloadJson, CancellationToken ct = default)
    {
        var study = new Study
        {
            UserId = userId,
            Name = string.IsNullOrWhiteSpace(name) ? "Estudio sin nombre" : name.Trim(),
            PayloadJson = payloadJson,
            UpdatedAtUtc = DateTime.UtcNow
        };
        db.Studies.Add(study);
        await db.SaveChangesAsync(ct);
        return study;
    }

    /// <summary>Devuelve false si el estudio no existe o no pertenece al usuario.</summary>
    public async Task<bool> DeleteAsync(int userId, int studyId, CancellationToken ct = default)
    {
        var study = await db.Studies.SingleOrDefaultAsync(s => s.Id == studyId && s.UserId == userId, ct);
        if (study is null)
            return false;
        db.Studies.Remove(study);
        await db.SaveChangesAsync(ct);
        return true;
    }
}
