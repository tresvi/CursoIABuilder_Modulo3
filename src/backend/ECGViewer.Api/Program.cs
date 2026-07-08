using ECGViewer.Api.Auth;
using ECGViewer.Api.Data;
using ECGViewer.Api.Dsp;
using ECGViewer.Api.Excel;
using ECGViewer.Api.Signals;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseSqlite(builder.Configuration.GetConnectionString("Default") ?? "Data Source=ecgviewer.db"));
builder.Services.AddScoped<AuthService>();
builder.Services.AddScoped<StudyService>();

builder.Services.AddCors(options => options.AddDefaultPolicy(p =>
    p.WithOrigins("http://localhost:5173", "http://localhost:4173")
     .AllowAnyHeader()
     .AllowAnyMethod()));

var app = builder.Build();

// Crea el esquema si no existe (SQLite local; RNF-05 usuarios/sesiones).
using (var scope = app.Services.CreateScope())
    scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.EnsureCreated();

app.UseCors();

// ---- Helpers de autenticación ----
static string? BearerToken(HttpContext ctx)
{
    var header = ctx.Request.Headers.Authorization.ToString();
    return header.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase)
        ? header["Bearer ".Length..].Trim()
        : null;
}

async Task<int?> CurrentUserId(HttpContext ctx, AuthService auth) =>
    await auth.ValidateAsync(BearerToken(ctx));

// ---- Auth (RF-16, AC-19) ----
var authGroup = app.MapGroup("/api/auth");

authGroup.MapPost("/register", async (CredentialsDto dto, AuthService auth) =>
{
    var result = await auth.RegisterAsync(dto.Email, dto.Password);
    return result.Ok
        ? Results.Ok(new { token = result.Token })
        : Results.BadRequest(new { error = result.Error });
});

authGroup.MapPost("/login", async (CredentialsDto dto, AuthService auth) =>
{
    var result = await auth.LoginAsync(dto.Email, dto.Password);
    return result.Ok
        ? Results.Ok(new { token = result.Token })
        : Results.Json(new { error = result.Error }, statusCode: StatusCodes.Status401Unauthorized);
});

authGroup.MapPost("/logout", async (HttpContext ctx, AuthService auth) =>
{
    await auth.LogoutAsync(BearerToken(ctx));
    return Results.Ok();
});

// ---- Filtros DSP (RF-10, AC-12). Stateless; no requiere sesión. ----
app.MapPost("/api/filters/apply", (FilterRequest req) =>
{
    if (!FilterTypeParser.TryParse(req.Type, out var type))
        return Results.BadRequest(new { error = $"Tipo de filtro desconocido: '{req.Type}'." });
    try
    {
        var filtered = EcgFilter.Apply(req.Signal, req.SampleRateHz, type, req.LowHz, req.HighHz);
        return Results.Ok(new FilterResponse(filtered));
    }
    catch (ArgumentException ex)
    {
        return Results.BadRequest(new { error = ex.Message });
    }
});

// ---- Excel (RF-12, RF-13, AC-14, AC-15) ----
app.MapPost("/api/excel/export", (ExcelExportDto dto) =>
{
    if (dto.Time is null || dto.Value is null || dto.Time.Length != dto.Value.Length)
        return Results.BadRequest(new { error = "Tiempo y valor deben tener el mismo largo." });
    var bytes = EcgExcel.Export(new EcgSignal(dto.Time, dto.Value));
    return Results.File(bytes,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "ecg.xlsx");
});

app.MapPost("/api/excel/import", async (HttpRequest request) =>
{
    if (!request.HasFormContentType)
        return Results.BadRequest(new { error = "Se espera multipart/form-data con un archivo." });
    var form = await request.ReadFormAsync();
    var file = form.Files.GetFile("file");
    if (file is null)
        return Results.BadRequest(new { error = "Falta el archivo 'file'." });
    try
    {
        await using var stream = file.OpenReadStream();
        var signal = EcgExcel.Import(stream);
        return Results.Ok(new { time = signal.Time, value = signal.Value });
    }
    catch (SignalFormatException ex)
    {
        return Results.BadRequest(new { error = ex.Message });
    }
});

// ---- Estudios con aislamiento por usuario (RF-15, RF-17, AC-18, AC-20) ----
var studies = app.MapGroup("/api/studies");

studies.MapGet("", async (HttpContext ctx, AuthService auth, StudyService svc) =>
{
    var userId = await CurrentUserId(ctx, auth);
    if (userId is null) return Results.Unauthorized();
    return Results.Ok(await svc.ListAsync(userId.Value));
});

studies.MapGet("/{id:int}", async (int id, HttpContext ctx, AuthService auth, StudyService svc) =>
{
    var userId = await CurrentUserId(ctx, auth);
    if (userId is null) return Results.Unauthorized();
    var study = await svc.GetAsync(userId.Value, id);
    // Un estudio ajeno es indistinguible de uno inexistente (AC-20).
    return study is null
        ? Results.NotFound()
        : Results.Ok(new { id = study.Id, name = study.Name, payload = study.PayloadJson, updatedAtUtc = study.UpdatedAtUtc });
});

studies.MapPost("", async (SaveStudyDto dto, HttpContext ctx, AuthService auth, StudyService svc) =>
{
    var userId = await CurrentUserId(ctx, auth);
    if (userId is null) return Results.Unauthorized();
    var study = await svc.SaveAsync(userId.Value, dto.Name, dto.Payload ?? "{}");
    return Results.Ok(new { id = study.Id, name = study.Name, updatedAtUtc = study.UpdatedAtUtc });
});

studies.MapDelete("/{id:int}", async (int id, HttpContext ctx, AuthService auth, StudyService svc) =>
{
    var userId = await CurrentUserId(ctx, auth);
    if (userId is null) return Results.Unauthorized();
    return await svc.DeleteAsync(userId.Value, id) ? Results.NoContent() : Results.NotFound();
});

app.Run();

// DTOs de transporte
record CredentialsDto(string Email, string Password);
record ExcelExportDto(double[] Time, double[] Value);
record SaveStudyDto(string Name, string? Payload);

// Necesario para exponer Program a WebApplicationFactory en tests de integración.
public partial class Program;
