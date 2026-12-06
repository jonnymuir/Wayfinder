
using YamlDotNet.Serialization;

namespace Wayfinder.Models.ServiceDesign.Calculations;

/// <summary>
/// Declarative calculation block for a service blueprint. Fields are evaluated in
/// declaration order against the instance's input values (plus any service-sourced
/// inputs the host supplies); series are bounded comprehensions over an integer range.
/// The expression language is total — arithmetic, comparisons, boolean logic, and a
/// whitelisted function set only. There is no eval, no member access, no side effects.
/// </summary>
public sealed record ServiceBlueprintCalculationSet
{
    /// <summary>Named lookup tables (e.g. actuarial factor tables).</summary>
    public IReadOnlyDictionary<string, ServiceBlueprintCalculationTable>? Tables { get; init; }

    /// <summary>
    /// Named calculated fields, evaluated in declaration order. A field may reference
    /// inputs and any field declared before it.
    /// </summary>
    public IReadOnlyDictionary<string, ServiceBlueprintCalculationField> Fields { get; init; }
        = new Dictionary<string, ServiceBlueprintCalculationField>();

    /// <summary>Named series — one row per integer step of the loop variable.</summary>
    public IReadOnlyDictionary<string, ServiceBlueprintCalculationSeries>? Series { get; init; }

    /// <summary>
    /// The function packs these calculations call, each at a major version. A pack function
    /// (<c>uk.isNino</c>) can only be called when its pack is listed here, and saving the blueprint on
    /// a host without that pack at that version fails validation.
    /// </summary>
    public IReadOnlyList<ServiceBlueprintCalculationRequirement>? Requires { get; init; }
}

/// <summary>One function pack a blueprint's calculations rely on: <c>{ pack: uk, version: 1 }</c>.</summary>
public sealed record ServiceBlueprintCalculationRequirement
{
    public string Pack { get; init; } = "";

    public int Version { get; init; }
}

/// <summary>A single calculated field.</summary>
public sealed record ServiceBlueprintCalculationField
{
    /// <summary>Expression to evaluate. Null when <see cref="Source"/> is "service".</summary>
    public string? Expr { get; init; }

    /// <summary>
    /// "service" marks a value the host application supplies at render time (the declared
    /// seam for maths that lives in an external system of record).
    /// </summary>
    public string? Source { get; init; }

    /// <summary>
    /// Optional display format applied wherever this field's value is shown
    /// (stat-groups, summary-lists). Currently supported: "gbp" (£, no pence).
    /// The raw value stays numeric inside expressions.
    /// </summary>
    public string? Format { get; init; }

    /// <summary>
    /// Only meaningful with <see cref="Source"/> "service": the kind of value the host supplies —
    /// "number", "string" or "boolean". Purely an authoring-time aid: with a declared kind,
    /// static validation can give a "string"/"boolean" field a safe placeholder ("" / false) and
    /// so verify every <c>showWhen</c>/calculation/stage rule that reads it, instead of skipping
    /// those checks. A "number" field additionally needs <see cref="Default"/> (0 is a real value,
    /// not a safe stand-in for "nothing supplied yet"). Omit for a value with no scalar kind (an
    /// object handed back whole, e.g. a member record) and declare <see cref="Shape"/> instead —
    /// a field with neither stays statically unverifiable. Never consulted at runtime; the host's
    /// own resolver still supplies the real value.
    /// </summary>
    public string? ValueKind { get; init; }

    /// <summary>
    /// Only meaningful with <see cref="Source"/> "service": a stand-in value for authoring-time
    /// validation only, parsed per <see cref="ValueKind"/> (so "0" is the number zero when
    /// ValueKind is "number"). Lets static validation evaluate every expression that reads this
    /// field against a concrete value. Never a runtime fallback — if the host's resolver fails to
    /// supply the value, that is still an error at render time, not silently papered over.
    /// </summary>
    public string? Default { get; init; }

    /// <summary>
    /// Only meaningful with <see cref="Source"/> "service": declares the properties of a
    /// service-sourced value the host hands back as an object rather than a scalar (a member
    /// record, an address, anything with its own nested fields) — <see cref="ValueKind"/> alone
    /// has no way to describe that shape, since it only names a single scalar kind. Each entry is
    /// itself either a leaf (its own <see cref="ValueKind"/>/<see cref="Default"/>) or another
    /// nested <see cref="Shape"/>, so this declares arbitrarily deep object graphs the same way
    /// the field itself would if it were scalar. With a declared shape, static validation builds a
    /// real placeholder object at authoring time — dotted-path expressions like <c>member.tier</c>
    /// resolve against it exactly as <c>CalculationEvaluator.ResolvePath</c> resolves them at
    /// runtime, rather than leaving every expression that reads through this field unverifiable.
    /// Mutually exclusive with <see cref="ValueKind"/> in practice (an object has no single scalar
    /// kind) — a field with neither stays unresolvable, same as before this existed.
    /// </summary>
    public IReadOnlyDictionary<string, ServiceBlueprintCalculationFieldShape>? Shape { get; init; }
}

/// <summary>
/// One property within a <see cref="ServiceBlueprintCalculationField.Shape"/> declaration — either
/// a scalar leaf (<see cref="ValueKind"/>, with an optional <see cref="Default"/> exactly like a
/// top-level service field) or a further nested <see cref="Shape"/> for a property that is itself
/// an object. Recursive by design: an object-shaped service value can nest arbitrarily deep (e.g.
/// <c>member.address.postcode</c>), and this mirrors that without a separate type per level.
/// </summary>
public sealed record ServiceBlueprintCalculationFieldShape
{
    /// <summary>
    /// The scalar kind of this leaf property — "number", "string" or "boolean". Omit when
    /// <see cref="Shape"/> is set instead (this property is itself an object, not a scalar).
    /// </summary>
    public string? ValueKind { get; init; }

    /// <summary>
    /// A stand-in value for this leaf property, parsed per <see cref="ValueKind"/> — same
    /// precedence and "number needs a default, string/boolean can fall back to a safe placeholder"
    /// rule as <see cref="ServiceBlueprintCalculationField.Default"/>.
    /// </summary>
    public string? Default { get; init; }

    /// <summary>Nested properties, when this property is itself an object rather than a scalar.</summary>
    public IReadOnlyDictionary<string, ServiceBlueprintCalculationFieldShape>? Shape { get; init; }
}

/// <summary>
/// A one-dimensional lookup table. Keys are numeric; <c>lookup(name, key)</c> clamps
/// below the first and above the last key, and interpolates between keys per
/// <see cref="Interpolate"/>.
/// </summary>
public sealed record ServiceBlueprintCalculationTable
{
    /// <summary>"linear" (default) or "step" (use the nearest key at or below).</summary>
    public string? Interpolate { get; init; }

    /// <summary>Key → value pairs. Keys are parsed as invariant decimals.</summary>
    [YamlMember(DefaultValuesHandling = DefaultValuesHandling.OmitEmptyCollections)]
    public IReadOnlyDictionary<string, decimal> Values { get; init; }
        = new Dictionary<string, decimal>();

    /// <summary>
    /// Code → text pairs, for translating codes: <c>lookup(table, 'M')</c> gives the text for code
    /// <c>M</c>, matched exactly, and a code not in the table is an error. A table has either
    /// <see cref="Values"/> or <see cref="Codes"/>, not both.
    /// </summary>
    public IReadOnlyDictionary<string, string>? Codes { get; init; }
}

/// <summary>
/// A bounded comprehension: for each integer value of <see cref="Over"/> from
/// <see cref="From"/> to <see cref="To"/> (inclusive, step 1), evaluate each expression
/// in <see cref="Values"/> with the loop variable in scope. Produces one row per step.
/// </summary>
public sealed record ServiceBlueprintCalculationSeries
{
    /// <summary>Loop variable name, available to the value expressions.</summary>
    public string Over { get; init; } = "";

    /// <summary>Expression for the inclusive lower bound.</summary>
    public string From { get; init; } = "";

    /// <summary>Expression for the inclusive upper bound.</summary>
    public string To { get; init; } = "";

    /// <summary>Named value expressions evaluated per row.</summary>
    public IReadOnlyDictionary<string, string> Values { get; init; }
        = new Dictionary<string, string>();
}
