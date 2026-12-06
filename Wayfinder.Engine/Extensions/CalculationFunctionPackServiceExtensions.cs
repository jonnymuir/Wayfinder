using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Wayfinder.Services.Calculations;

namespace Wayfinder.Engine.Extensions;

public static class CalculationFunctionPackServiceExtensions
{
    /// <summary>
    /// Installs function packs, so blueprints that declare them in <c>calculations.requires</c> can call
    /// their functions (<c>uk.isNino(nino)</c>). The engine and the authoring service both use the one
    /// <see cref="CalculationFunctionRegistry"/> built from every registered pack. Call it once per pack
    /// or with several; a pack name used twice fails at startup.
    /// </summary>
    public static IServiceCollection AddCalculationFunctionPacks(this IServiceCollection services, params ICalculationFunctionPack[] packs)
    {
        ArgumentNullException.ThrowIfNull(services);
        ArgumentNullException.ThrowIfNull(packs);
        foreach (var pack in packs)
        {
            services.AddSingleton(pack);
        }

        services.TryAddSingleton(provider => CalculationFunctionRegistry.Create(provider.GetServices<ICalculationFunctionPack>()));
        return services;
    }
}
