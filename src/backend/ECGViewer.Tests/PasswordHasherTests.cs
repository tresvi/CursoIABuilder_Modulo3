using ECGViewer.Api.Auth;

namespace ECGViewer.Tests;

public class PasswordHasherTests
{
    [Fact]
    public void Hash_no_es_la_contrasena_en_texto_plano()
    {
        const string password = "S3cr3t-Passw0rd";
        var hash = PasswordHasher.Hash(password);
        Assert.NotEqual(password, hash);
        Assert.DoesNotContain(password, hash);
        Assert.StartsWith("$2", hash); // prefijo bcrypt
    }

    [Fact]
    public void Verify_true_para_contrasena_correcta()
    {
        var hash = PasswordHasher.Hash("correct horse battery staple");
        Assert.True(PasswordHasher.Verify("correct horse battery staple", hash));
    }

    [Fact]
    public void Verify_false_para_contrasena_incorrecta()
    {
        var hash = PasswordHasher.Hash("correct horse battery staple");
        Assert.False(PasswordHasher.Verify("wrong password", hash));
    }

    [Fact]
    public void Dos_hashes_de_la_misma_contrasena_difieren_por_la_sal()
    {
        var a = PasswordHasher.Hash("same");
        var b = PasswordHasher.Hash("same");
        Assert.NotEqual(a, b);
        Assert.True(PasswordHasher.Verify("same", a));
        Assert.True(PasswordHasher.Verify("same", b));
    }
}
