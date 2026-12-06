using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using ModelContextProtocol.Server;
using Wayfinder.Services.Calculations;

namespace Wayfinder.Engine.Mcp;

/// <summary>
/// The functions an expression can call on this host, including the function packs it installed, so an
/// agent authoring a blueprint knows exactly which pack functions exist here and how to declare them.
/// </summary>
[McpServerResourceType]
public static class CalculationFunctionCatalogResource
{
    private static readonly JsonSerializerOptions Json = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull,
        WriteIndented = true,
    };

    [McpServerResource(
        Name = "calculation-functions",
        UriTemplate = "service-blueprint-docs://calculation-functions",
        Title = "Calculation Functions on This Host",
        MimeType = "application/json")]
    [System.ComponentModel.Description(
        "Every function a calculation expression can call on this host: the built-in ones, and each installed function " +
        "pack's functions by the namespaced name an expression uses (uk.isNino), with the pack, its version, argument " +
        "counts and what each does. A blueprint that calls a pack function declares the pack in calculations.requires.")]
    public static string CalculationFunctions(IServiceProvider services) =>
        JsonSerializer.Serialize(
            (services.GetService<CalculationFunctionRegistry>() ?? CalculationFunctionRegistry.Core).Catalog(), Json);
}
