using System.Security.Cryptography;
using ECGViewer.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace ECGViewer.Api.Auth;

public sealed class AuthResult
{
    public bool Ok { get; init; }
    public string? Error { get; init; }
    public string? Token { get; init; }
    public int UserId { get; init; }

    public static AuthResult Fail(string error) => new() { Ok = false, Error = error };
    public static AuthResult Success(string token, int userId) => new() { Ok = true, Token = token, UserId = userId };
}

/// <summary>
/// Registro, login y validación de sesiones. Las contraseñas se guardan con bcrypt (RNF-05)
/// y las sesiones expiran tras 24 h de inactividad (RNF-06).
/// </summary>
public sealed class AuthService(AppDbContext db)
{
    public static readonly TimeSpan SessionIdleTimeout = TimeSpan.FromHours(24);

    public async Task<AuthResult> RegisterAsync(string email, string password, CancellationToken ct = default)
    {
        email = Normalize(email);
        if (!IsValidEmail(email))
            return AuthResult.Fail("Email inválido.");
        if (string.IsNullOrWhiteSpace(password) || password.Length < 8)
            return AuthResult.Fail("La contraseña debe tener al menos 8 caracteres.");
        if (await db.Users.AnyAsync(u => u.Email == email, ct))
            return AuthResult.Fail("Ya existe una cuenta con ese email.");

        var user = new User { Email = email, PasswordHash = PasswordHasher.Hash(password) };
        db.Users.Add(user);
        await db.SaveChangesAsync(ct);

        return await StartSessionAsync(user.Id, ct);
    }

    public async Task<AuthResult> LoginAsync(string email, string password, CancellationToken ct = default)
    {
        email = Normalize(email);
        var user = await db.Users.SingleOrDefaultAsync(u => u.Email == email, ct);
        // Verifica siempre (aunque el usuario no exista) para no filtrar por tiempo si el email existe.
        bool ok = user is not null && PasswordHasher.Verify(password, user.PasswordHash);
        if (!ok)
            return AuthResult.Fail("Credenciales inválidas.");

        return await StartSessionAsync(user!.Id, ct);
    }

    /// <summary>
    /// Devuelve el userId si el token corresponde a una sesión válida y no expirada, y renueva
    /// su marca de actividad. Devuelve null si el token no existe o la sesión expiró (RNF-06).
    /// </summary>
    public async Task<int?> ValidateAsync(string? token, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(token))
            return null;

        var session = await db.Sessions.SingleOrDefaultAsync(s => s.Token == token, ct);
        if (session is null)
            return null;

        if (DateTime.UtcNow - session.LastActivityUtc > SessionIdleTimeout)
        {
            db.Sessions.Remove(session);
            await db.SaveChangesAsync(ct);
            return null;
        }

        session.LastActivityUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        return session.UserId;
    }

    public async Task LogoutAsync(string? token, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(token)) return;
        var session = await db.Sessions.SingleOrDefaultAsync(s => s.Token == token, ct);
        if (session is not null)
        {
            db.Sessions.Remove(session);
            await db.SaveChangesAsync(ct);
        }
    }

    private async Task<AuthResult> StartSessionAsync(int userId, CancellationToken ct)
    {
        var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        db.Sessions.Add(new Session { Token = token, UserId = userId, LastActivityUtc = DateTime.UtcNow });
        await db.SaveChangesAsync(ct);
        return AuthResult.Success(token, userId);
    }

    private static string Normalize(string email) => (email ?? "").Trim().ToLowerInvariant();

    private static bool IsValidEmail(string email) =>
        !string.IsNullOrWhiteSpace(email) && email.Contains('@') && email.Contains('.') && email.Length <= 254;
}
