using ECGViewer.Api.Auth;

namespace ECGViewer.Tests;

public class AuthServiceTests
{
    [Fact]
    public async Task Register_crea_usuario_y_devuelve_token()
    {
        using var db = new TestDb();
        var auth = new AuthService(db.Context);

        var result = await auth.RegisterAsync("Ana@Example.com", "supersecreta");

        Assert.True(result.Ok);
        Assert.False(string.IsNullOrWhiteSpace(result.Token));
    }

    [Fact]
    public async Task Register_rechaza_email_duplicado()
    {
        using var db = new TestDb();
        var auth = new AuthService(db.Context);
        await auth.RegisterAsync("ana@example.com", "supersecreta");

        var dup = await auth.RegisterAsync("ana@example.com", "otraclave123");

        Assert.False(dup.Ok);
    }

    [Fact]
    public async Task Register_rechaza_contrasena_corta()
    {
        using var db = new TestDb();
        var auth = new AuthService(db.Context);
        var result = await auth.RegisterAsync("ana@example.com", "corta");
        Assert.False(result.Ok);
    }

    [Fact]
    public async Task Login_falla_con_contrasena_incorrecta()
    {
        using var db = new TestDb();
        var auth = new AuthService(db.Context);
        await auth.RegisterAsync("ana@example.com", "supersecreta");

        var login = await auth.LoginAsync("ana@example.com", "equivocada");

        Assert.False(login.Ok);
    }

    [Fact]
    public async Task Login_exitoso_devuelve_token_valido()
    {
        using var db = new TestDb();
        var auth = new AuthService(db.Context);
        await auth.RegisterAsync("ana@example.com", "supersecreta");

        var login = await auth.LoginAsync("ana@example.com", "supersecreta");
        Assert.True(login.Ok);

        var userId = await auth.ValidateAsync(login.Token);
        Assert.NotNull(userId);
    }

    [Fact]
    public async Task Sesion_expira_tras_24h_de_inactividad()
    {
        using var db = new TestDb();
        var auth = new AuthService(db.Context);
        var reg = await auth.RegisterAsync("ana@example.com", "supersecreta");

        // Simula 25 h de inactividad retrocediendo la última actividad de la sesión.
        var session = db.Context.Sessions.Single(s => s.Token == reg.Token);
        session.LastActivityUtc = DateTime.UtcNow - TimeSpan.FromHours(25);
        await db.Context.SaveChangesAsync();

        var userId = await auth.ValidateAsync(reg.Token);
        Assert.Null(userId); // RNF-06
    }

    [Fact]
    public async Task Token_invalido_no_valida()
    {
        using var db = new TestDb();
        var auth = new AuthService(db.Context);
        Assert.Null(await auth.ValidateAsync("token-que-no-existe"));
        Assert.Null(await auth.ValidateAsync(null));
    }
}
