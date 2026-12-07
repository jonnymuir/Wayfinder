namespace Wayfinder.Services.Calculations;

/// <summary>
/// A set of calculation functions a host installs, such as checks for one country's identifiers.
/// A blueprint calls its functions by namespaced name (<c>uk.isNino(nino)</c>) and declares the
/// pack it relies on in <c>calculations.requires</c>, so a blueprint can never call code the host
/// did not register.
/// </summary>
public interface ICalculationFunctionPack
{
    /// <summary>The namespace, such as <c>uk</c>: letters and digits, starting with a letter.</summary>
    string Name { get; }

    /// <summary>The major version. A change in any function's behaviour is a new version.</summary>
    int Version { get; }

    IReadOnlyList<ICalculationFunction> Functions { get; }
}

/// <summary>
/// One function in a pack. Values in, value out: it gets the evaluated arguments (decimal, string,
/// bool, <see cref="DateOnly"/> or null) and nothing else, no scope, clock or I/O, and returns one
/// of those kinds. Bad input is a <see cref="CalculationException"/>; any other exception is turned
/// into one, so a defective function fails one expression and never a request.
/// </summary>
public interface ICalculationFunction
{
    /// <summary>The name within the pack, such as <c>isNino</c>.</summary>
    string Name { get; }

    int MinArguments { get; }

    int MaxArguments { get; }

    /// <summary>What it does, for validation messages, the function catalog and authoring agents.</summary>
    string Description { get; }

    /// <summary>A name for each argument, in order, for editors and agents; empty when the pack gives none.</summary>
    IReadOnlyList<string> Parameters => [];

    object? Invoke(IReadOnlyList<object?> arguments);
}

/// <summary>One function an expression can call on this host, as the catalog lists it.</summary>
/// <param name="Name">The name to call it by: <c>round</c>, or <c>uk.isNino</c> for a pack function.</param>
/// <param name="Pack">The pack it comes from, or null for a built-in function.</param>
/// <param name="PackVersion">The pack's major version, or null for a built-in function.</param>
/// <param name="MaxArguments">The most arguments it takes, or null when it takes any number.</param>
/// <param name="Parameters">A name for each argument, in order; the first <paramref name="MinArguments"/> are required.</param>
public sealed record CalculationFunctionDescriptor(
    string Name, string? Pack, int? PackVersion, int MinArguments, int? MaxArguments, string Description, IReadOnlyList<string> Parameters);
