using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using TutorPlatform.Services;

namespace TutorPlatform.Controllers;

[ApiController]
[Route("api/wallet")]
[Authorize(Roles = "Tutor")]
public class WalletController : ControllerBase
{
    private readonly WalletService _wallet;

    public WalletController(WalletService wallet)
    {
        _wallet = wallet;
    }

    private int CurrentUserId =>
        int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : 0;

    [HttpGet("me")]
    public async Task<IActionResult> GetMyWallet(CancellationToken ct)
    {
        if (CurrentUserId <= 0) return Unauthorized();
        var data = await _wallet.GetTutorWalletAsync(CurrentUserId, ct);
        return Ok(data);
    }

    [HttpPost("withdraw")]
    public async Task<IActionResult> RequestWithdrawal([FromBody] CreateWithdrawalRequestDto dto, CancellationToken ct)
    {
        if (CurrentUserId <= 0) return Unauthorized();
        var res = await _wallet.CreateWithdrawalRequestAsync(CurrentUserId, dto, ct);
        return res.Success
            ? StatusCode(res.StatusCode, new { message = res.Message, data = res.Data })
            : StatusCode(res.StatusCode, new { message = res.Message });
    }

    [HttpPost("withdrawals/{id:int}/sync")]
    public async Task<IActionResult> SyncWithdrawal(int id, CancellationToken ct)
    {
        if (CurrentUserId <= 0) return Unauthorized();
        var res = await _wallet.SyncWithdrawalAsync(CurrentUserId, id, ct);
        return res.Success
            ? StatusCode(res.StatusCode, new { message = res.Message, data = res.Data })
            : StatusCode(res.StatusCode, new { message = res.Message });
    }
}
