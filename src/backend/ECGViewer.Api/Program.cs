using ECGViewer.Api.Data;
using ECGViewer.Api.Dsp;
using ECGViewer.Api.Excel;
using ECGViewer.Api.Signals;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseSqlite(builder.Configuration.GetConnectionString("Default") ?? "Data Source=ecgviewer.db"));
builder.Services.AddScoped<StudyService>();

builder.Services.AddCors(options => options.AddDefaultPolicy(p =>
    p.WithOrigins("http://localhost:5173", "http://localhost:4173")
     .AllowAnyHeader()
     .AllowAnyMethod()));

var app = builder.Build();

// Crea el esquema si no existe (SQLite local para estudios guardados).
using (var scope = app.Services.CreateScope())
    scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.EnsureCreated();

app.UseCors();

// ---- Filtros DSP (RF-10, AC-12). Stateless. ----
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

// ---- Estudios guardados (RF-15). Libre acceso: sin usuarios. ----
var studies = app.MapGroup("/api/studies");

studies.MapGet("", async (StudyService svc) => Results.Ok(await svc.ListAsync()));

studies.MapGet("/{id:int}", async (int id, StudyService svc) =>
{
    var study = await svc.GetAsync(id);
    return study is null
        ? Results.NotFound()
        : Results.Ok(new { id = study.Id, name = study.Name, payload = study.PayloadJson, updatedAtUtc = study.UpdatedAtUtc });
});

studies.MapPost("", async (SaveStudyDto dto, StudyService svc) =>
{
    var study = await svc.SaveAsync(dto.Name, dto.Payload ?? "{}");
    return Results.Ok(new { id = study.Id, name = study.Name, updatedAtUtc = study.UpdatedAtUtc });
});

studies.MapDelete("/{id:int}", async (int id, StudyService svc) =>
    await svc.DeleteAsync(id) ? Results.NoContent() : Results.NotFound());

app.Run();

// DTOs de transporte
record ExcelExportDto(double[] Time, double[] Value);
record SaveStudyDto(string Name, string? Payload);

// Necesario para exponer Program a WebApplicationFactory en tests de integración.
public partial class Program;
