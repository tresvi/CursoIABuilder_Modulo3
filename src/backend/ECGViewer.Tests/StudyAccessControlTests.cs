using ECGViewer.Api.Auth;
using ECGViewer.Api.Data;

namespace ECGViewer.Tests;

/// <summary>Control de acceso: un usuario nunca ve estudios de otro (RF-17, AC-20).</summary>
public class StudyAccessControlTests
{
    private static async Task<int> NewUser(AuthService auth, AppDbContext ctx, string email)
    {
        var r = await auth.RegisterAsync(email, "supersecreta");
        return (await auth.ValidateAsync(r.Token))!.Value;
    }

    [Fact]
    public async Task Usuario_A_no_puede_leer_estudio_de_usuario_B()
    {
        using var db = new TestDb();
        var auth = new AuthService(db.Context);
        var studies = new StudyService(db.Context);

        int a = await NewUser(auth, db.Context, "a@example.com");
        int b = await NewUser(auth, db.Context, "b@example.com");

        var studyOfB = await studies.SaveAsync(b, "ECG de B", "{\"markers\":[]}");

        // A pide el estudio de B: recibe null (indistinguible de inexistente).
        var seenByA = await studies.GetAsync(a, studyOfB.Id);
        Assert.Null(seenByA);

        // B sí lo ve.
        var seenByB = await studies.GetAsync(b, studyOfB.Id);
        Assert.NotNull(seenByB);
    }

    [Fact]
    public async Task Listado_solo_incluye_estudios_propios()
    {
        using var db = new TestDb();
        var auth = new AuthService(db.Context);
        var studies = new StudyService(db.Context);

        int a = await NewUser(auth, db.Context, "a@example.com");
        int b = await NewUser(auth, db.Context, "b@example.com");

        await studies.SaveAsync(a, "A1", "{}");
        await studies.SaveAsync(a, "A2", "{}");
        await studies.SaveAsync(b, "B1", "{}");

        var listA = await studies.ListAsync(a);
        Assert.Equal(2, listA.Count);
        Assert.All(listA, s => Assert.StartsWith("A", s.Name));
    }

    [Fact]
    public async Task Usuario_A_no_puede_borrar_estudio_de_usuario_B()
    {
        using var db = new TestDb();
        var auth = new AuthService(db.Context);
        var studies = new StudyService(db.Context);

        int a = await NewUser(auth, db.Context, "a@example.com");
        int b = await NewUser(auth, db.Context, "b@example.com");

        var studyOfB = await studies.SaveAsync(b, "ECG de B", "{}");

        bool deletedByA = await studies.DeleteAsync(a, studyOfB.Id);
        Assert.False(deletedByA);

        // Sigue existiendo para B.
        Assert.NotNull(await studies.GetAsync(b, studyOfB.Id));
    }
}
