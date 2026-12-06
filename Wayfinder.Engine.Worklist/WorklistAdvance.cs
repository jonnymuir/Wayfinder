using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Wayfinder.Engine.Abstractions;
using Wayfinder.Engine.Http;
using Wayfinder.Models.ServiceDesign;
using Wayfinder.Rendering.GovUk;

namespace Wayfinder.Engine.Worklist;

/// <summary>One worklist item: the route prefix it is mounted under, its blueprint and its request.</summary>
internal sealed record WorklistItem(string Prefix, string BlueprintKey, string InstanceId)
{
    public string ItemUrl => $"{Prefix}/{BlueprintKey}/{InstanceId}";
}

/// <summary>
/// <c>POST {prefix}/{blueprintKey}/{instanceId}/advance</c>: applies uploads, advances, and redirects to
/// wherever the caseworker's next move is. Anything that stops the advance (an upload problem, a stage
/// rule, or the engine refusing it outright, such as a stale state version) shows the item again with
/// the problem, so a click is never silently dropped.
/// </summary>
internal static class WorklistAdvance
{
    public static async Task<IResult> HandleAsync(WorklistItem item, HttpContext ctx)
    {
        var services = ctx.RequestServices;
        var engine = services.GetRequiredService<IProcessManager>();
        var options = services.GetRequiredService<IOptions<WorklistOptions>>().Value;
        var actor = (UserId: options.ResolveUserId(ctx), TenantId: options.ResolveTenantId!(ctx), Profile: options.ResolveAccessProfile!(ctx));
        var current = engine.GetCurrent(item.BlueprintKey, actor.TenantId, actor.UserId, actor.Profile, item.InstanceId);

        var form = await ctx.Request.ReadFormAsync();
        var page = new ItemPage(item, ctx, options);
        var stateVersion = int.TryParse(form["stateVersion"], out var version) ? version : current.StateVersion;
        var fieldValues = GovUkStageJourney.CoerceFieldValues(form, current.Render);

        var fileErrors = await StageFileUploads.ApplyFileUploadsAsync(
            form, current.Render, item.InstanceId, services.GetRequiredService<IServiceRequestFileStorage>(), fieldValues);
        if (fileErrors.Count > 0)
        {
            return page.Show(current with { Problems = fileErrors });
        }

        var result = engine.Advance(item.InstanceId, actor.TenantId, actor.UserId, actor.Profile, form["action"].ToString(), stateVersion, fieldValues);
        if (result.Problems.Count > 0)
        {
            return page.Show(result.Render is not null ? result : current with { Problems = result.Problems });
        }

        // PRG, but back to whichever place actually has the caseworker's next move: advancing to a
        // non-terminal stage stays on the item page; advancing to a terminal decision or into a wait
        // (defer) goes back to the queue.
        var next = engine.GetCurrent(item.BlueprintKey, actor.TenantId, actor.UserId, actor.Profile, item.InstanceId);
        var hasMoreToDoHere = next.Render?.AvailableActions.Count > 0 || next.ResponseState == "defer";
        return Results.Redirect(hasMoreToDoHere ? item.ItemUrl : item.Prefix);
    }

    private sealed class ItemPage(WorklistItem item, HttpContext ctx, WorklistOptions options)
    {
        public IResult Show(ServiceRequestResponseEnvelope envelope) => Results.Content(
            options.RenderPage!(
                options.ReviewPageTitle,
                ctx.RequestServices.GetRequiredService<GovUkComponentRenderer>().RenderJourneyBody(
                    envelope, $"{item.ItemUrl}/advance", WayfinderAntiforgery.MintRequestVerificationToken(ctx)),
                ctx),
            "text/html");
    }
}
