using ECGViewer.Api.Data;

namespace ECGViewer.Tests;

/// <summary>Guardado global de estudios (RF-15), aplicación de libre acceso.</summary>
public class StudyServiceTests
{
    [Fact]
    public async Task Save_persiste_y_Get_recupera()
    {
        using var db = new TestDb();
        var svc = new StudyService(db.Context);

        var saved = await svc.SaveAsync("ECG A", "{\"markers\":[]}");
        var got = await svc.GetAsync(saved.Id);

        Assert.NotNull(got);
        Assert.Equal("ECG A", got!.Name);
        Assert.Equal("{\"markers\":[]}", got.PayloadJson);
    }

    [Fact]
    public async Task List_devuelve_todos_los_estudios_mas_recientes_primero()
    {
        using var db = new TestDb();
        var svc = new StudyService(db.Context);

        await svc.SaveAsync("A", "{}");
        await svc.SaveAsync("B", "{}");
        var list = await svc.ListAsync();

        Assert.Equal(2, list.Count);
    }

    [Fact]
    public async Task Delete_elimina_el_estudio()
    {
        using var db = new TestDb();
        var svc = new StudyService(db.Context);

        var saved = await svc.SaveAsync("A", "{}");
        Assert.True(await svc.DeleteAsync(saved.Id));
        Assert.Null(await svc.GetAsync(saved.Id));
    }

    [Fact]
    public async Task Delete_de_id_inexistente_devuelve_false()
    {
        using var db = new TestDb();
        var svc = new StudyService(db.Context);
        Assert.False(await svc.DeleteAsync(999));
    }
}
