using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.Json.Serialization.Metadata;
using Wayfinder.Engine.Models;
using Wayfinder.Engine.Services;
using Wayfinder.Models.ServiceDesign;
using Wayfinder.Models.ServiceDesign.Components;
using Wayfinder.Models.ServiceDesign.SupportSystems;
using Wayfinder.Services.Calculations;
using Wayfinder.TypeGen;

// Generates the editor's TypeScript model from the C# model it edits, so the two cannot drift.
//   dotnet run --project Wayfinder.TypeGen -- write <output.ts>   regenerate the file
//   dotnet run --project Wayfinder.TypeGen -- check <output.ts>   fail if the file is stale (CI)
if (args is not [var mode and ("write" or "check"), var path])
{
    Console.Error.WriteLine("usage: Wayfinder.TypeGen (write|check) <output.ts>");
    return 2;
}

// A blueprint travels as YAML; the authoring API's catalogs and outcomes are JSON.
var apiJson = new JsonSerializerOptions(JsonSerializerDefaults.Web)
{
    DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    TypeInfoResolver = new DefaultJsonTypeInfoResolver(),
};
var generated = new TypeScriptEmitter()
    .Add(new YamlWireContract(), typeof(ServiceBlueprint))
    .Add(
        new JsonWireContract(apiJson),
        typeof(ComponentDescriptor),
        typeof(SupportSystemDescriptor),
        typeof(ServiceBlueprintValidationOutcome),
        typeof(ServiceBlueprintSaveOutcome),
        typeof(DesignNote),
        typeof(CalculationFunctionDescriptor))
    .Constant(
        "calculationFunctions",
        "readonly CalculationFunctionDescriptor[]",
        "Every built-in calculation function, from Wayfinder.Calculations' own catalog: the editor's completions and help.",
        JsonSerializer.Serialize(CalculationFunctionRegistry.Core.Catalog(), new JsonSerializerOptions(apiJson) { WriteIndented = true }))
    .Render();

if (mode == "write")
{
    await File.WriteAllTextAsync(path, generated);
    return 0;
}

var current = File.Exists(path) ? await File.ReadAllTextAsync(path) : "";
if (current == generated)
{
    return 0;
}

Console.Error.WriteLine(
    $"{path} is out of date with the C# model. Regenerate it:\n" +
    "  dotnet run --project Wayfinder.TypeGen -- write " + path);
return 1;
