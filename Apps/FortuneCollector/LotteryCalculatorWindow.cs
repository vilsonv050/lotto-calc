using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed class LotteryCalculatorWindow : Form
{
    private const string Host = "lottery.fortunecollector.test";
    private const string ContentPolicy = "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
    private static readonly Dictionary<string, string> Assets = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        { "/stolotoall.html", "text/html; charset=utf-8" },
        { "/stolotorapido.html", "text/html; charset=utf-8" },
        { "/stolotodrive.html", "text/html; charset=utf-8" },
        { "/stolotoultra.html", "text/html; charset=utf-8" },
        { "/stolotopro.html", "text/html; charset=utf-8" },
        { "/stolotosix.html", "text/html; charset=utf-8" },
        { "/stolotofour.html", "text/html; charset=utf-8" },
        { "/stolotomini.html", "text/html; charset=utf-8" },
        { "/stolotoseven.html", "text/html; charset=utf-8" },
        { "/stolotobigsport.html", "text/html; charset=utf-8" },
        { "/stolotofiveplus.html", "text/html; charset=utf-8" },
        { "/stolotosixplus.html", "text/html; charset=utf-8" },
        { "/stolotohunt.html", "text/html; charset=utf-8" },
        { "/stolotochallenge.html", "text/html; charset=utf-8" },
        { "/stolotokeno.html", "text/html; charset=utf-8" },
        { "/stolotocombo.html", "text/html; charset=utf-8" },
        { "/stolotochange.html", "text/html; charset=utf-8" },
        { "/stolotoexpress.html", "text/html; charset=utf-8" },
        { "/stolotorussian.html", "text/html; charset=utf-8" },
        { "/stolotohome.html", "text/html; charset=utf-8" },
        { "/stolotoshoe.html", "text/html; charset=utf-8" },
        { "/stolotograb.html", "text/html; charset=utf-8" },
        { "/stolotozabava.html", "text/html; charset=utf-8" },
        { "/stolotodriver.html", "text/html; charset=utf-8" },
        { "/stolotomaniafour.html", "text/html; charset=utf-8" },
        { "/stolotomaniafive.html", "text/html; charset=utf-8" },
        { "/stolotoring.html", "text/html; charset=utf-8" },
        { "/stolotomoment.html", "text/html; charset=utf-8" },
        { "/stolotoalfa.html", "text/html; charset=utf-8" },
        { "/stolotolite.html", "text/html; charset=utf-8" },
        { "/stolotoall.mjs", "text/javascript; charset=utf-8" },
        { "/stolotorapido.mjs", "text/javascript; charset=utf-8" },
        { "/stolotodrive.mjs", "text/javascript; charset=utf-8" },
        { "/stolotoultra.mjs", "text/javascript; charset=utf-8" },
        { "/stolotopro.mjs", "text/javascript; charset=utf-8" },
        { "/stolotosix.mjs", "text/javascript; charset=utf-8" },
        { "/stoloto-four-math.mjs", "text/javascript; charset=utf-8" },
        { "/stoloto-four-ui.mjs", "text/javascript; charset=utf-8" },
        { "/stolotofour-math.mjs", "text/javascript; charset=utf-8" },
        { "/stolotofour.mjs", "text/javascript; charset=utf-8" },
        { "/stolotomini-math.mjs", "text/javascript; charset=utf-8" },
        { "/stolotomini.mjs", "text/javascript; charset=utf-8" },
        { "/stolotoseven-math.mjs", "text/javascript; charset=utf-8" },
        { "/stolotoseven.mjs", "text/javascript; charset=utf-8" },
        { "/stoloto-plus-math.mjs", "text/javascript; charset=utf-8" },
        { "/stoloto-plus-ui.mjs", "text/javascript; charset=utf-8" },
        { "/stolotobigsport-math.mjs", "text/javascript; charset=utf-8" },
        { "/stolotobigsport.mjs", "text/javascript; charset=utf-8" },
        { "/stolotofiveplus-math.mjs", "text/javascript; charset=utf-8" },
        { "/stolotofiveplus.mjs", "text/javascript; charset=utf-8" },
        { "/stolotosixplus-math.mjs", "text/javascript; charset=utf-8" },
        { "/stolotosixplus.mjs", "text/javascript; charset=utf-8" },
        { "/stoloto-hunt-math.mjs", "text/javascript; charset=utf-8" },
        { "/stoloto-hunt-ui.mjs", "text/javascript; charset=utf-8" },
        { "/stolotohunt-math.mjs", "text/javascript; charset=utf-8" },
        { "/stolotohunt.mjs", "text/javascript; charset=utf-8" },
        { "/stolotochallenge-math.mjs", "text/javascript; charset=utf-8" },
        { "/stolotochallenge.mjs", "text/javascript; charset=utf-8" },
        { "/stolotokeno-math.mjs", "text/javascript; charset=utf-8" },
        { "/stolotokeno.mjs", "text/javascript; charset=utf-8" },
        { "/stoloto-ticket-math.mjs", "text/javascript; charset=utf-8" },
        { "/stoloto-ticket-ui.mjs", "text/javascript; charset=utf-8" },
        { "/stolotocombo-math.mjs", "text/javascript; charset=utf-8" },
        { "/stolotocombo.mjs", "text/javascript; charset=utf-8" },
        { "/stolotochange-math.mjs", "text/javascript; charset=utf-8" },
        { "/stolotochange.mjs", "text/javascript; charset=utf-8" },
        { "/stolotoexpress-math.mjs", "text/javascript; charset=utf-8" },
        { "/stolotoexpress.mjs", "text/javascript; charset=utf-8" },
        { "/stolotorussian.mjs", "text/javascript; charset=utf-8" },
        { "/stolotohome.mjs", "text/javascript; charset=utf-8" },
        { "/stolotoshoe.mjs", "text/javascript; charset=utf-8" },
        { "/stolotoshoe-math.mjs", "text/javascript; charset=utf-8" },
        { "/stolotograb.mjs", "text/javascript; charset=utf-8" },
        { "/stolotograb-math.mjs", "text/javascript; charset=utf-8" },
        { "/stolotozabava.mjs", "text/javascript; charset=utf-8" },
        { "/stolotodriver.mjs", "text/javascript; charset=utf-8" },
        { "/stolotomaniafour.mjs", "text/javascript; charset=utf-8" },
        { "/stolotomaniafive.mjs", "text/javascript; charset=utf-8" },
        { "/stolotozabava-math.mjs", "text/javascript; charset=utf-8" },
        { "/stolotoring.mjs", "text/javascript; charset=utf-8" },
        { "/stolotoring-math.mjs", "text/javascript; charset=utf-8" },
        { "/stoloto-loto-ui.mjs", "text/javascript; charset=utf-8" },
        { "/stoloto-loto-math.mjs", "text/javascript; charset=utf-8" },
        { "/stoloto-alpha-ui.mjs", "text/javascript; charset=utf-8" },
        { "/stolotomoment-math.mjs", "text/javascript; charset=utf-8" },
        { "/stolotomoment.mjs", "text/javascript; charset=utf-8" },
        { "/stolotoalfa-math.mjs", "text/javascript; charset=utf-8" },
        { "/stolotoalfa.mjs", "text/javascript; charset=utf-8" },
        { "/stolotolite-math.mjs", "text/javascript; charset=utf-8" },
        { "/stolotolite.mjs", "text/javascript; charset=utf-8" },
        { "/stolotoall-math.mjs", "text/javascript; charset=utf-8" },
        { "/stolotorapido-math.mjs", "text/javascript; charset=utf-8" },
        { "/stolotodrive-math.mjs", "text/javascript; charset=utf-8" },
        { "/stolotoultra-math.mjs", "text/javascript; charset=utf-8" },
        { "/stolotopro-math.mjs", "text/javascript; charset=utf-8" },
        { "/stolotosix-math.mjs", "text/javascript; charset=utf-8" },
        { "/stoloto-rapido-ui.mjs", "text/javascript; charset=utf-8" },
        { "/stoloto-rapido-prices.mjs", "text/javascript; charset=utf-8" },
        { "/stolotoall-logo.svg", "image/svg+xml" },
        { "/stolotorapido-logo.png", "image/png" },
        { "/stolotodrive-logo.png", "image/png" },
        { "/stolotoultra-logo.png", "image/png" },
        { "/stolotopro-logo.png", "image/png" },
        { "/stolotosix-logo.png", "image/png" },
        { "/stolotofour-logo.png", "image/png" },
        { "/stolotomini-logo.png", "image/png" },
        { "/stolotoseven-logo.png", "image/png" },
        { "/stolotobigsport-logo.png", "image/png" },
        { "/stolotofiveplus-logo.png", "image/png" },
        { "/stolotosixplus-logo.png", "image/png" },
        { "/stolotohunt-logo.png", "image/png" },
        { "/stolotochallenge-logo.png", "image/png" },
        { "/stolotochallenge-simple-logo.png", "image/png" },
        { "/stolotokeno-logo.png", "image/png" },
        { "/stolotocombo-logo.png", "image/png" },
        { "/stolotocombo-crazy-logo.png", "image/png" },
        { "/stolotochange-logo.png", "image/png" },
        { "/stolotoexpress-logo.png", "image/png" },
        { "/stolotorussian-logo.png", "image/png" },
        { "/stolotorussian-milliard-logo.svg", "image/svg+xml" },
        { "/stolotorussian-milliard.mjs", "text/javascript; charset=utf-8" },
        { "/stolotorussian-milliard.css", "text/css; charset=utf-8" },
        { "/stolotohome-logo.png", "image/png" },
        { "/stolotoshoe-logo.png", "image/png" },
        { "/stolotograb-logo.png", "image/png" },
        { "/stolotozabava-logo.png", "image/png" },
        { "/stolotodriver-logo.svg", "image/svg+xml" },
        { "/stolotomaniafour-logo.png", "image/png" },
        { "/stolotomaniafive-logo.png", "image/png" },
        { "/stolotoring-logo.png", "image/png" },
        { "/stolotomoment-logo.png", "image/png" },
        { "/stolotoalfa-logo.png", "image/png" },
        { "/stolotolite-logo.png", "image/png" },
        { "/stolotoall.css", "text/css; charset=utf-8" },
        { "/stolotorapido.css", "text/css; charset=utf-8" },
        { "/stolotodrive.css", "text/css; charset=utf-8" },
        { "/stolotoultra.css", "text/css; charset=utf-8" },
        { "/stolotopro.css", "text/css; charset=utf-8" },
        { "/stolotosix.css", "text/css; charset=utf-8" },
        { "/stoloto-four-ui.css", "text/css; charset=utf-8" },
        { "/stolotoseven.css", "text/css; charset=utf-8" },
        { "/stoloto-plus-ui.css", "text/css; charset=utf-8" },
        { "/stolotobigsport.css", "text/css; charset=utf-8" },
        { "/stoloto-hunt-ui.css", "text/css; charset=utf-8" },
        { "/stolotokeno.css", "text/css; charset=utf-8" },
        { "/stoloto-ticket-ui.css", "text/css; charset=utf-8" },
        { "/stolotoexpress.css", "text/css; charset=utf-8" },
        { "/stolotoshoe.css", "text/css; charset=utf-8" },
        { "/stolotograb.css", "text/css; charset=utf-8" },
        { "/stolotozabava.css", "text/css; charset=utf-8" },
        { "/stolotodriver.css", "text/css; charset=utf-8" },
        { "/stoloto-mania.css", "text/css; charset=utf-8" },
        { "/stoloto-bonus.html", "text/html; charset=utf-8" },
        { "/stoloto-bonus.css", "text/css; charset=utf-8" },
        { "/stoloto-bonus-ui.mjs", "text/javascript; charset=utf-8" },
        { "/stoloto-bonus-log.mjs", "text/javascript; charset=utf-8" },
        { "/stolotobonusmines.mjs", "text/javascript; charset=utf-8" },
        { "/stolotobonusmines-logo.png", "image/png" },
        { "/stolotobonusbarrels.mjs", "text/javascript; charset=utf-8" },
        { "/stolotobonusbarrels-logo.png", "image/png" },
        { "/stolotobonusplinko.mjs", "text/javascript; charset=utf-8" },
        { "/stolotobonusplinko-logo.png", "image/png" },
        { "/stolotobonustreasure.mjs", "text/javascript; charset=utf-8" },
        { "/stolotobonustreasure-logo.png", "image/png" },
        { "/stolotobonuscarnival.mjs", "text/javascript; charset=utf-8" },
        { "/stolotobonuscarnival-logo.png", "image/png" },
        { "/stolotobonuscharge.mjs", "text/javascript; charset=utf-8" },
        { "/stolotobonusvillage.mjs", "text/javascript; charset=utf-8" },
        { "/stolotobonuscharge-logo.png", "image/png" },
        { "/stolotobonusvillage-logo.png", "image/png" },
        { "/stoloto-instant.html", "text/html; charset=utf-8" },
        { "/stoloto-instant.css", "text/css; charset=utf-8" },
        { "/stoloto-instant-ui.mjs", "text/javascript; charset=utf-8" },
        { "/stoloto-instant-math.mjs", "text/javascript; charset=utf-8" },
        { "/stoloto-instant-check.mjs", "text/javascript; charset=utf-8" },
        { "/stoloto-instant-check.css", "text/css; charset=utf-8" },
        { "/stoloto-instant-log.mjs", "text/javascript; charset=utf-8" },
        { "/stoloto-instant-log.css", "text/css; charset=utf-8" },
        { "/stolotoice.mjs", "text/javascript; charset=utf-8" },
        { "/stolotoice-ticket.png", "image/png" },
        { "/stolotoice-rules.png", "image/png" },
        { "/stolotolemons.mjs", "text/javascript; charset=utf-8" },
        { "/stolotolemons-ticket.png", "image/png" },
        { "/stolotosymbols.mjs", "text/javascript; charset=utf-8" },
        { "/stolotosymbols-ticket.png", "image/png" },
        { "/stolotogolf.mjs", "text/javascript; charset=utf-8" },
        { "/stolotogolf-ticket.png", "image/png" },
        { "/stolotogolf-rules.bmp", "image/bmp" },
        { "/stolotonewyear.mjs", "text/javascript; charset=utf-8" },
        { "/stolotonewyear-ticket.png", "image/png" },
        { "/stolotonewyear-block.mjs", "text/javascript; charset=utf-8" },
        { "/stolotonewyear-block.css", "text/css; charset=utf-8" },
        { "/stolotosevens.mjs", "text/javascript; charset=utf-8" },
        { "/stolotosevens-ticket.png", "image/png" },
        { "/stolotobowling.mjs", "text/javascript; charset=utf-8" },
        { "/stolotobowling-ticket.png", "image/png" },
        { "/stolotopostcard.mjs", "text/javascript; charset=utf-8" },
        { "/stolotopostcard-ticket.png", "image/png" },
        { "/stolotopostcard-rules.bmp", "image/bmp" },
        { "/stolotoluckday.mjs", "text/javascript; charset=utf-8" },
        { "/stolotoluckday-ticket.png", "image/png" },
        { "/stolotopattern.mjs", "text/javascript; charset=utf-8" },
        { "/stolotopattern-preview.png", "image/png" },
        { "/stolotopattern-ticket.png", "image/png" },
        { "/stolotofivebyten.mjs", "text/javascript; charset=utf-8" },
        { "/stolotofivebyten-preview.png", "image/png" },
        { "/stolotofivebyten-ticket.png", "image/png" },
        { "/stolotomaynine.mjs", "text/javascript; charset=utf-8" },
        { "/stolotomaynine-preview.png", "image/png" },
        { "/stolotomaynine-ticket.png", "image/png" },
        { "/stolotogto.mjs", "text/javascript; charset=utf-8" },
        { "/stolotogto-preview.png", "image/png" },
        { "/stolotogto-ticket.png", "image/png" },
        { "/stolotogoldseekers.mjs", "text/javascript; charset=utf-8" },
        { "/stolotogoldseekers-preview.png", "image/png" },
        { "/stolotogoldseekers-ticket.png", "image/png" },
        { "/stolotospacewalk.mjs", "text/javascript; charset=utf-8" },
        { "/stolotospacewalk-preview.png", "image/png" },
        { "/stolotospacewalk-ticket.png", "image/png" },
        { "/stolototear.mjs", "text/javascript; charset=utf-8" },
        { "/stolototear-preview.png", "image/png" },
        { "/stolototear-ticket.png", "image/png" },
        { "/stolotocolors.mjs", "text/javascript; charset=utf-8" },
        { "/stolotocolors-preview.png", "image/png" },
        { "/stolotocolors-ticket.png", "image/png" },
        { "/stolotothreelemons.mjs", "text/javascript; charset=utf-8" },
        { "/stolotothreelemons-ticket.png", "image/png" },
        { "/stolotoring.css", "text/css; charset=utf-8" },
        { "/stoloto-loto-ui.css", "text/css; charset=utf-8" },
        { "/stoloto-alpha-ui.css", "text/css; charset=utf-8" },
        { "/stolotomoment.css", "text/css; charset=utf-8" },
        { "/stoloto-common.mjs", "text/javascript; charset=utf-8" },
        { "/stoloto3.html", "text/html; charset=utf-8" },
        { "/stoloto3.mjs", "text/javascript; charset=utf-8" },
        { "/stoloto3-tickets.mjs", "text/javascript; charset=utf-8" },
        { "/stoloto3-math.mjs", "text/javascript; charset=utf-8" },
        { "/stoloto-logo.svg", "image/svg+xml" },
        { "/stoloto3-logo.svg", "image/svg+xml" },
        { "/stoloto.css", "text/css; charset=utf-8" },
        { "/eights.html", "text/html; charset=utf-8" },
        { "/eights.mjs", "text/javascript; charset=utf-8" },
        { "/eights-math.mjs", "text/javascript; charset=utf-8" },
        { "/eights.css", "text/css; charset=utf-8" },
        { "/top.html", "text/html; charset=utf-8" },
        { "/trilogy.html", "text/html; charset=utf-8" },
        { "/ui.mjs", "text/javascript; charset=utf-8" },
        { "/math.mjs", "text/javascript; charset=utf-8" },
        { "/help.mjs", "text/javascript; charset=utf-8" },
        { "/generator.mjs", "text/javascript; charset=utf-8" },
        { "/styles.css", "text/css; charset=utf-8" }
    };

    private readonly WebView2 view = new WebView2 { Dock = DockStyle.Fill };
    private readonly CancellationTokenSource lifetime = new CancellationTokenSource();
    private readonly LotteryCalculatorArchive archive;
    private readonly string game;
    private readonly StolotoTop3Archive stoloto;
    private readonly TaskCompletionSource<bool> ready = new TaskCompletionSource<bool>();
    internal event Action<string> CalculatorRequested;

    internal LotteryCalculatorWindow(string game, LotteryCalculatorArchive archive, bool verification, StolotoTop3Archive stoloto = null)
    {
        if (!Titles.ContainsKey(game)) throw new ArgumentOutOfRangeException("game");
        this.game = game;
        this.archive = archive;
        this.stoloto = stoloto;
        if (IsStoloto(game) && !IsOffline(game) && stoloto == null) throw new ArgumentNullException("stoloto");
        Text = GameTitle(game) + (IsStoloto(game) ? " — Столото" : " — НЛОТО") + " — FortuneCollector";
        if (IsEight(game))
        {
            // Match the page while WebView2 starts and before its first paint.
            BackColor = Color.FromArgb(16, 15, 17);
            view.DefaultBackgroundColor = BackColor;
        }
        else if (IsStoloto(game))
        {
            BackColor = IsBonus(game) ? Color.FromArgb(18, 21, 30) :
                game == "stolotobowling" ? Color.FromArgb(9, 24, 48) :
                game == "stolotopostcard" ? Color.FromArgb(16, 36, 34) :
                game == "stolotoluckday" ? Color.FromArgb(31, 16, 29) :
                game == "stolotopattern" ? Color.FromArgb(11, 35, 23) :
                game == "stolotofivebyten" ? Color.FromArgb(45, 10, 32) :
                game == "stolotomaynine" ? Color.FromArgb(29, 22, 22) :
                game == "stolotogto" ? Color.FromArgb(36, 14, 19) :
                game == "stolotogoldseekers" ? Color.FromArgb(25, 20, 13) :
                game == "stolotospacewalk" ? Color.FromArgb(16, 14, 47) :
                game == "stolototear" ? Color.FromArgb(29, 21, 51) :
                game == "stolotocolors" ? Color.FromArgb(39, 13, 47) :
                game == "stolotothreelemons" ? Color.FromArgb(9, 36, 27) :
                game == "stolotogolf" ? Color.FromArgb(11, 28, 43) :
                game == "stolotonewyear" ? Color.FromArgb(14, 33, 30) :
                game == "stolotosevens" ? Color.FromArgb(11, 25, 34) :
                game == "stolotoice" ? Color.FromArgb(21, 20, 19) :
                game == "stolotolemons" ? Color.FromArgb(13, 30, 29) :
                game == "stolotosymbols" ? Color.FromArgb(27, 21, 42) :
                game == "stolotomoment" ? Color.FromArgb(30, 19, 27) :
                game == "stolotoalfa" ? Color.FromArgb(17, 19, 24) : game == "stolotolite" ? Color.FromArgb(16, 18, 21) :
                game == "stolotorussian" ? Color.FromArgb(23, 20, 23) : game == "stolotohome" ? Color.FromArgb(13, 23, 35) :
                game == "stolotoshoe" ? Color.FromArgb(16, 27, 23) : game == "stolotograb" ? Color.FromArgb(17, 17, 16) :
                game == "stolotozabava" ? Color.FromArgb(16, 19, 18) :
                game == "stolotodriver" ? Color.FromArgb(12, 17, 35) :
                game == "stolotomaniafour" ? Color.FromArgb(25, 21, 31) : game == "stolotomaniafive" ? Color.FromArgb(18, 27, 26) :
                game == "stolotoring" ? Color.FromArgb(25, 22, 27) :
                game == "stolotoexpress" ? Color.FromArgb(25, 23, 25) :
                (game == "stolotocombo" || game == "stolotochange") ? Color.FromArgb(16, 18, 21) :
                game == "stolotokeno" ? Color.FromArgb(16, 18, 37) :
                game == "stolotobigsport" ? Color.FromArgb(16, 21, 19) :
                (game == "stolotosixplus" || game == "stolotofiveplus") ? Color.FromArgb(14, 20, 27) :
                game == "stolotoseven" ? Color.FromArgb(20, 16, 30) :
                (game == "stolotofour" || game == "stolotomini" || game == "stolotohunt" || game == "stolotochallenge") ? Color.FromArgb(17, 19, 24) :
                game == "stolotopro" ? Color.FromArgb(35, 23, 36) : game == "stolotosix" ? Color.FromArgb(23, 23, 24) : game == "stolotoultra" ? Color.FromArgb(30, 33, 43) : game == "stolotodrive" ? Color.FromArgb(22, 18, 19) : game == "stolotorapido" ? Color.FromArgb(8, 24, 29) : game == "stolotoall" ? Color.Black : Color.FromArgb(11, 10, 18);
            view.DefaultBackgroundColor = BackColor;
        }
        Width = 1200;
        Height = 820;
        MinimumSize = new Size(420, 400);
        StartPosition = FormStartPosition.CenterScreen;
        if (verification)
        {
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            Location = new Point(SystemInformation.VirtualScreen.Right + 50, SystemInformation.VirtualScreen.Bottom + 50);
        }
        Controls.Add(view);
    }

    internal static readonly string[] StolotoKeys = { "stoloto3", "stolotoall", "stolotorapido", "stolotodrive", "stolotoultra", "stolotopro", "stolotosix", "stolotofour", "stolotomini", "stolotoseven", "stolotosixplus", "stolotofiveplus", "stolotobigsport", "stolotohunt", "stolotochallenge", "stolotokeno", "stolotocombo", "stolotochange", "stolotoexpress", "stolotomoment", "stolotoalfa", "stolotolite", "stolotorussian", "stolotohome", "stolotoring", "stolotoshoe", "stolotograb", "stolotozabava", "stolotodriver", "stolotomaniafour", "stolotomaniafive" };
    internal static string ArchiveKey(string key)
    {
        switch (key)
        {
            case "stolotozabava": return "stolotoall";
            case "stolotodriver": return "stolotohome";
            case "stolotomaniafour": return "stolotoalfa";
            case "stolotomaniafive": return "stolotolite";
            default: return key;
        }
    }
    internal static readonly string[] InstantKeys = { "stolotoice", "stolotolemons", "stolotosymbols",
        "stolotogolf", "stolotonewyear", "stolotosevens",
        "stolotobowling", "stolotopostcard", "stolotoluckday",
        "stolototear", "stolotocolors", "stolotothreelemons",
        "stolotogto", "stolotogoldseekers", "stolotospacewalk",
        "stolotopattern", "stolotofivebyten", "stolotomaynine" };
    internal static bool IsInstant(string key) { return Array.IndexOf(InstantKeys, key) >= 0; }
    internal static readonly string[] BonusKeys = { "stolotobonusmines", "stolotobonusbarrels", "stolotobonusplinko",
        "stolotobonustreasure", "stolotobonuscarnival", "stolotobonuscharge", "stolotobonusvillage" };
    internal static bool IsBonus(string key) { return Array.IndexOf(BonusKeys, key) >= 0; }
    internal static bool IsOffline(string key) { return IsInstant(key) || IsBonus(key); }
    internal static bool IsStoloto(string key) { return Array.IndexOf(StolotoKeys, key) >= 0 || IsOffline(key); }
    internal static readonly string[] Eights = { "super8", "great8", "big8", "bank8" };
    private static readonly Dictionary<string, string> Titles = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        { "stolotobonusmines", "Сапёр" }, { "stolotobonusbarrels", "Волшебные бочонки" },
        { "stolotobonusplinko", "Плинко" },
        { "stolotobonustreasure", "Поиск сокровищ" }, { "stolotobonuscarnival", "Карнавал сладостей" },
        { "stolotobonuscharge", "Заряд удачи" },
        { "stolotobonusvillage", "Новогодняя деревня" },
        { "stoloto3", "Топ-3" }, { "stolotoall", "Всё или ничего" },
        { "stolotorapido", "Рапидо Старт" }, { "stolotodrive", "Рапидо Драйв" },
        { "stolotoultra", "Рапидо Ультра" }, { "stolotopro", "Рапидо Про" },
        { "stolotosix", "Спортлото 6 из 45" },
        { "stolotofour", "Спортлото 4 из 20" },
        { "stolotomini", "Спортлото 4 из 20 Мини" },
        { "stolotoseven", "Спортлото 7 из 49" },
        { "stolotosixplus", "Спортлото 6 из 45 Плюс" },
        { "stolotofiveplus", "Спортлото 5 из 36" },
        { "stolotobigsport", "Большое Спортлото" },
        { "stolotohunt", "Охота" }, { "stolotochallenge", "Охота. Вызов" },
        { "stolotokeno", "КЕНО" },
        { "stolotocombo", "Остатки сладки" }, { "stolotochange", "Удача на сдачу" },
        { "stolotorussian", "Русское лото" }, { "stolotohome", "Жилищная лотерея" },
        { "stolotoshoe", "Золотая подкова" },
        { "stolotograb", "ХочуСхвачу" },
        { "stolotozabava", "Забава от Русского лото" },
        { "stolotodriver", "Драйвер удачи" },
        { "stolotomaniafour", "Альфа-Мания 4×20" },
        { "stolotomaniafive", "Альфа-Мания 5×36" },
        { "stolotoice", "Узоры на льду" },
        { "stolotolemons", "Лимоны" },
        { "stolotosymbols", "Символы удачи" },
        { "stolotogolf", "Гольф" },
        { "stolotonewyear", "С Новым Годом!" },
        { "stolotosevens", "777" },
        { "stolotobowling", "Боулинг" },
        { "stolotopostcard", "Открытка" },
        { "stolotoluckday", "Удачный день" },
        { "stolotopattern", "Узор удачи" },
        { "stolotofivebyten", "5 на 10" },
        { "stolotomaynine", "9 Мая" },
        { "stolotogto", "ГТО" },
        { "stolotogoldseekers", "Золотоискатели" },
        { "stolotospacewalk", "Звездная экспедиция" },
        { "stolototear", "Моментальный отрыв" },
        { "stolotocolors", "Цвет удачи" },
        { "stolotothreelemons", "Три лимона" },
        { "stolotoring", "Золотое кольцо от Русского лото" },
        { "stolotoexpress", "Русское лото Экспресс" },
        { "stolotomoment", "Лови момент" }, { "stolotoalfa", "4×20 Альфа" }, { "stolotolite", "5×36" },
        { "top", "Топ 12х24" }, { "trilogy", "Трилогия" },
        { "super8", "Супер 8" }, { "great8", "Великолепная 8" },
        { "big8", "Большая 8" }, { "bank8", "Накопительная 8" }
    };

    internal static bool IsEight(string key) { return Array.IndexOf(Eights, key) >= 0; }
    internal static string GameTitle(string key) { return Titles[key]; }

    internal static string DefaultDesign(string key)
    {
        return key == "stolotorussian" ? "russian" : key == "stolotocombo" ? "sweet" :
            key == "stolotochallenge" ? "challenge" : null;
    }

    internal static string DesignTitle(string key, string design)
    {
        if (design == DefaultDesign(key)) return GameTitle(key);
        if (key == "stolotorussian" && design == "milliard") return "Новогодний Миллиард";
        if (key == "stolotocombo" && design == "crazy") return "Безумное комбо";
        if (key == "stolotochallenge" && design == "simple") return "Проще, чем дважды два";
        throw new ArgumentOutOfRangeException("design");
    }

    private string requestedDesign;
    private int designRevision;

    internal async Task SelectDesignAsync(string design)
    {
        if (IsDisposed || lifetime.IsCancellationRequested) return;
        DesignTitle(game, design);
        requestedDesign = design;
        int revision = ++designRevision;
        // StartAsync applies the most recent click if the page is still loading.
        if (!ready.Task.IsCompleted || view.CoreWebView2 == null) return;
        var encoded = WebViewConfiguration.CreateSerializer().Serialize(design);
        string result = await WebViewConfiguration.WithTimeout(view.CoreWebView2.ExecuteScriptAsync(
            "window.fortuneDesign && window.fortuneDesign(" + encoded + ")"), TimeSpan.FromSeconds(10), lifetime.Token);
        if (revision == designRevision && !IsDisposed && result != "true")
            throw new InvalidOperationException("Не удалось сменить оформление калькулятора.");
    }

    private static string DocumentPath(string key)
    {
        if (IsBonus(key)) return "/stoloto-bonus.html?game=" + key;
        if (IsInstant(key)) return "/stoloto-instant.html?game=" + key;
        return IsEight(key) ? "/eights.html?game=" + key : "/" + key + ".html";
    }

    internal async Task StartAsync(Task<CoreWebView2Environment> environment, string design = null)
    {
        requestedDesign = design;
        var engine = await WebViewConfiguration.WithTimeout(environment, TimeSpan.FromSeconds(45), lifetime.Token);
        await view.EnsureCoreWebView2Async(engine);
        lifetime.Token.ThrowIfCancellationRequested();
        var core = view.CoreWebView2;
        WebViewConfiguration.Configure(core);
        if (DefaultDesign(game) != null)
        {
            core.DocumentTitleChanged += (sender, args) =>
            {
                if (!IsDisposed && !String.IsNullOrWhiteSpace(core.DocumentTitle))
                    Text = core.DocumentTitle;
            };
        }
        core.NavigationStarting += NavigationStarting;
        core.NewWindowRequested += OpenOperatorPage;
        core.NavigationCompleted += (sender, args) =>
        {
            if (args.IsSuccess) ready.TrySetResult(true);
            else ready.TrySetException(new IOException("Не удалось открыть встроенный калькулятор: " + args.WebErrorStatus));
        };
        core.AddWebResourceRequestedFilter("https://*", CoreWebView2WebResourceContext.All);
        core.AddWebResourceRequestedFilter("http://*", CoreWebView2WebResourceContext.All);
        core.WebResourceRequested += HandleRequest;
        core.Navigate("https://" + Host + DocumentPath(game));
        await WebViewConfiguration.WithTimeout(ready.Task, TimeSpan.FromSeconds(45), lifetime.Token);
        if (requestedDesign != null) await SelectDesignAsync(requestedDesign);
    }

    private static bool IsLocal(Uri uri)
    {
        return uri != null && uri.Scheme == "https" && uri.Host == Host && uri.IsDefaultPort && uri.UserInfo.Length == 0;
    }

    private void NavigationStarting(object sender, CoreWebView2NavigationStartingEventArgs args)
    {
        Uri uri;
        args.Cancel = true;
        if (!Uri.TryCreate(args.Uri, UriKind.Absolute, out uri) || !IsLocal(uri)) return;
        string target = null;
        foreach (var key in Titles.Keys)
            if (uri.PathAndQuery == DocumentPath(key)) { target = key; break; }
        if (target == null) return;
        if (target == game) { args.Cancel = false; return; }
        var handler = CalculatorRequested;
        if (handler != null) BeginInvoke(handler, target);
    }

    private void OpenOperatorPage(object sender, CoreWebView2NewWindowRequestedEventArgs args)
    {
        args.Handled = true;
        Uri uri;
        if (!Uri.TryCreate(args.Uri, UriKind.Absolute, out uri) || uri.Scheme != "https" ||
            !uri.IsDefaultPort || uri.UserInfo.Length != 0) return;
        if (game == "stolotobonusvillage")
        {
            if (uri.Host != "derevnya2027.stoloto.ru" || uri.AbsolutePath != "/" ||
                uri.Query.Length != 0 || uri.Fragment.Length != 0) return;
        }
        else if (IsBonus(game))
        {
            string slug = game == "stolotobonusmines" ? "minesweeper" :
                game == "stolotobonusbarrels" ? "rl30" : game == "stolotobonusplinko" ? "plinko" :
                game == "stolotobonustreasure" ? "treasureIsland" : game == "stolotobonuscarnival" ? "sweetsCarnival" :
                game == "stolotobonuscharge" ? "luckyCharge" : null;
            if (slug == null) return;
            if (uri.Host != "www.stoloto.ru" || uri.AbsolutePath != "/bonus/games/" + slug ||
                uri.Query.Length != 0 || uri.Fragment.Length != 0) return;
        }
        else if (IsInstant(game))
        {
            if (uri.Host != "www.stoloto.ru" || uri.AbsolutePath != "/ml" || uri.Query.Length != 0) return;
        }
        else if (IsStoloto(game))
        {
            string slug = game == "stolotodriver" ? "draiver-udachi" :
                game == "stolotomaniafour" ? "4x20alfa" : game == "stolotomaniafive" ? "5x36lite" :
                game == "stolotomoment" ? "lovi_moment" : game == "stolotoalfa" ? "4x20alfa" :
                game == "stolotolite" ? "5x36lite" : game == "stolotocombo" ? "ostatki-sladki" : game == "stolotochange" ? "udachanasdachu" :
                game == "stolotoshoe" ? "fzp" : game == "stolotograb" ? "spec" : game == "stolotozabava" ? "zabavaloto" :
                game == "stolotorussian" ? "ruslotto" : game == "stolotohome" ? "gzhl" : game == "stolotoring" ? "goldenring" :
                game == "stolotoexpress" ? "rocketbingo" : game == "stolotohunt" ? "oxota" : game == "stolotochallenge" ? "oxota-vyzov" :
                game == "stolotokeno" ? "keno2" : game == "stolotosixplus" ? "6x45plus" : game == "stolotofiveplus" ? "5x36plus" :
                game == "stolotobigsport" ? "5x2" : game == "stolotofour" ? "4x20" : game == "stolotomini" ? "4x20mini" :
                game == "stolotoseven" ? "7x49" : game == "stolotopro" ? "rapidopro" : game == "stolotosix" ? "6x45" : game == "stolotoultra" ? "rapidoultra" : game == "stolotodrive" ? "rapidodrive" : game == "stolotorapido" ? "rapido2" : game == "stolotoall" ? "vin" : "top-3";
            bool ticket = slug == "ostatki-sladki" || slug == "udachanasdachu" || slug == "rocketbingo" ||
                slug == "fzp" || slug == "spec" || slug == "zabavaloto" ||
                slug == "ruslotto" || slug == "gzhl" || slug == "draiver-udachi" || slug == "goldenring" ||
                slug == "4x20alfa" || slug == "5x36lite";
            bool official = uri.Host == "www.stoloto.ru" && slug != "oxota-vyzov" && (slug == "top-3"
                ? (uri.AbsolutePath == "/new/top-3/archive" || uri.AbsolutePath == "/new/top-3/rules")
                : ((!ticket && slug != "keno2" && uri.AbsolutePath == "/" + slug) || uri.AbsolutePath == "/" + slug + "/archive"));
            if (uri.Host == "www.stoloto.ru" &&
                ((game == "stolotomaniafour" && uri.AbsolutePath == "/check-ticket/4x20alfa2") ||
                 (game == "stolotomaniafive" && uri.AbsolutePath == "/check-ticket/5x36lite2"))) official = true;
            if (game == "stolotodrive" && uri.Host == "www.stoloto.ru" && uri.AbsolutePath == "/rapido-drive/archive") official = true;
            if (game == "stolotoultra" && uri.Host == "m.stoloto.ru" && uri.AbsolutePath == "/rapido-ultra/archive/") official = true;
            if (game == "stolotopro" && uri.Host == "www.stoloto.ru" && uri.AbsolutePath == "/rapido/archive") official = true;
            if (game == "stolotosix" && uri.Host == "www.stoloto.ru" && uri.AbsolutePath == "/6x45/rules") official = true;
            bool source = uri.Host == "www.lotonews.ru" && uri.AbsolutePath == "/draws/archive/" + slug;
            if (slug == "spec" && uri.Host == "www.stoloto.ru" &&
                (uri.AbsolutePath == "/spec/archive/" || uri.AbsolutePath == "/check-ticket/spec")) official = true;
            if (slug == "spec" && ((uri.Host == "vgl-sport.ru" && uri.AbsolutePath == "/spec") ||
                (uri.Host == "www.lotonews.ru" && uri.AbsolutePath == "/legal/"))) source = true;
            if (slug == "zabavaloto" && uri.Host == "www.lotonews.ru" && uri.AbsolutePath == "/draws/archive/zabavaloto/193941") source = true;
            if (slug == "oxota-vyzov" && uri.Host == "www.stoloto.ru" &&
                (uri.AbsolutePath == "/dvazhdydva/rules" || uri.AbsolutePath == "/dvazhdydva/archive")) official = true;
            if ((slug == "6x45plus" || slug == "5x36plus" || slug == "5x2" ||
                 slug == "oxota" || slug == "keno2" || ticket) &&
                uri.Host == "www.stoloto.ru" && uri.AbsolutePath == "/" + slug + "/rules") official = true;
            if (slug == "6x45plus" && uri.Host == "media.stoloto.ru" &&
                uri.AbsolutePath == "/article/vstrecajte-novuu-lotereu-sportloto-6-iz-45-plus-ot-stoloto") official = true;
            if (uri.Host == "www.lotonews.ru" &&
                ((slug == "4x20alfa" && uri.AbsolutePath == "/draws/archive/4x20alfa/8") ||
                (slug == "5x36lite" && uri.AbsolutePath == "/draws/archive/5x36lite/44") ||
                (slug == "ostatki-sladki" && uri.AbsolutePath == "/draws/archive/ostatki-sladki/27706") ||
                (slug == "udachanasdachu" && uri.AbsolutePath == "/draws/archive/udachanasdachu/1420") ||
                (slug == "oxota" && (uri.AbsolutePath == "/draws/archive/oxota/50181" ||
                   uri.AbsolutePath == "/draws/archive/oxota/50178" || uri.AbsolutePath == "/draws/archive/oxota/50135")) ||
                (slug == "oxota-vyzov" && uri.AbsolutePath == "/draws/archive/oxota-vyzov/347106") ||
                (slug == "6x45plus" && (uri.AbsolutePath == "/draws/archive/6x45plus/12731" || uri.AbsolutePath == "/draws/archive/6x45plus/12773")) ||
                (slug == "5x36plus" && (uri.AbsolutePath == "/draws/archive/5x36plus/171756" || uri.AbsolutePath == "/draws/archive/5x36plus/169564"))))
                source = true;
            if (game == "stolotoseven" && uri.Host == "www.stoloto.ru" && uri.AbsolutePath == "/7x49new/rules") official = true;
            if (game == "stolotoseven" && uri.Host == "www.lotonews.ru" &&
                (uri.AbsolutePath == "/draws/archive/7x49/24357" || uri.AbsolutePath == "/draws/archive/7x49/24521")) source = true;
            if ((game == "stolotofour" || game == "stolotomini") && uri.Host == "www.stoloto.ru" &&
                uri.AbsolutePath == "/" + slug + "/rules") official = true;
            if (game == "stolotomini" && uri.Host == "www.stoloto.ru" &&
                uri.AbsolutePath == "/press/news/2026/10/26/menishe-kategoriy-vyigryshey-v-sportloto-4-iz-20-mini") official = true;
            if (game == "stolotorussian" && uri.Host == "milliard.stoloto.ru" && uri.AbsolutePath == "/") official = true;
            if (uri.Query.Length != 0 || !(official || source)) return;
        }
        else if (uri.Host != "nloto.ru" || !IsOperatorLotteryPage(uri.AbsolutePath, "/lottery/" + archive.GetSlug(game))) return;
        try { Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true }); }
        catch (System.ComponentModel.Win32Exception error)
        {
            MessageBox.Show(this, error.Message, "Не удалось открыть официальную страницу",
                MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }

    private static bool IsOperatorLotteryPage(string path, string lottery)
    {
        return path == lottery + "/rules" || path == lottery + "/history" ||
            path.StartsWith(lottery + "/history/", StringComparison.Ordinal);
    }

    // Only names in Assets reach this method. Bundled entries stay in memory.
    private static byte[] ReadAsset(string name)
    {
        if (!name.StartsWith("stolotoultra", StringComparison.Ordinal) &&
            !name.StartsWith("stolotopro", StringComparison.Ordinal) &&
            !name.StartsWith("stolotosix", StringComparison.Ordinal) &&
            !name.StartsWith("stolotofour", StringComparison.Ordinal) &&
            !name.StartsWith("stolotomini", StringComparison.Ordinal) &&
            !name.StartsWith("stolotoseven", StringComparison.Ordinal) &&
            !name.StartsWith("stolotofiveplus", StringComparison.Ordinal) &&
            !name.StartsWith("stolotobigsport", StringComparison.Ordinal) &&
            !name.StartsWith("stolotohunt", StringComparison.Ordinal) &&
            !name.StartsWith("stolotochallenge", StringComparison.Ordinal) &&
            !name.StartsWith("stolotokeno", StringComparison.Ordinal) &&
            !name.StartsWith("stolotocombo", StringComparison.Ordinal) &&
            !name.StartsWith("stolotochange", StringComparison.Ordinal) &&
            !name.StartsWith("stolotorussian", StringComparison.Ordinal) &&
            !name.StartsWith("stolotohome", StringComparison.Ordinal) &&
            !name.StartsWith("stolotoshoe", StringComparison.Ordinal) &&
            !name.StartsWith("stolotograb", StringComparison.Ordinal) &&
            !name.StartsWith("stolotozabava", StringComparison.Ordinal) &&
            !name.StartsWith("stolotodriver", StringComparison.Ordinal) &&
            !name.StartsWith("stolotomania", StringComparison.Ordinal) &&
            name != "stoloto-mania.css" &&
            !name.StartsWith("stoloto-bonus", StringComparison.Ordinal) &&
            !name.StartsWith("stolotobonus", StringComparison.Ordinal) &&
            !name.StartsWith("stoloto-instant", StringComparison.Ordinal) &&
            !name.StartsWith("stolotobowling", StringComparison.Ordinal) &&
            !name.StartsWith("stolotopostcard", StringComparison.Ordinal) &&
            !name.StartsWith("stolotoluckday", StringComparison.Ordinal) &&
            !name.StartsWith("stolotopattern", StringComparison.Ordinal) &&
            !name.StartsWith("stolotofivebyten", StringComparison.Ordinal) &&
            !name.StartsWith("stolotomaynine", StringComparison.Ordinal) &&
            !name.StartsWith("stolotogto", StringComparison.Ordinal) &&
            !name.StartsWith("stolotogoldseekers", StringComparison.Ordinal) &&
            !name.StartsWith("stolotospacewalk", StringComparison.Ordinal) &&
            !name.StartsWith("stolototear", StringComparison.Ordinal) &&
            !name.StartsWith("stolotocolors", StringComparison.Ordinal) &&
            !name.StartsWith("stolotothreelemons", StringComparison.Ordinal) &&
            !name.StartsWith("stolotogolf", StringComparison.Ordinal) &&
            !name.StartsWith("stolotonewyear", StringComparison.Ordinal) &&
            !name.StartsWith("stolotoice", StringComparison.Ordinal) &&
            !name.StartsWith("stolotolemons", StringComparison.Ordinal) &&
            !name.StartsWith("stolotosymbols", StringComparison.Ordinal) &&
            !name.StartsWith("stolotoring", StringComparison.Ordinal) &&
            !name.StartsWith("stoloto-loto-", StringComparison.Ordinal) &&
            !name.StartsWith("stolotoexpress", StringComparison.Ordinal) &&
            !name.StartsWith("stolotomoment", StringComparison.Ordinal) &&
            !name.StartsWith("stolotoalfa", StringComparison.Ordinal) &&
            !name.StartsWith("stolotolite", StringComparison.Ordinal) &&
            !name.StartsWith("stoloto-alpha-", StringComparison.Ordinal) &&
            !name.StartsWith("stoloto-ticket-", StringComparison.Ordinal) &&
            !name.StartsWith("stoloto-hunt-", StringComparison.Ordinal) &&
            !name.StartsWith("stoloto-plus-", StringComparison.Ordinal) &&
            !name.StartsWith("stoloto-four-", StringComparison.Ordinal) &&
            !name.StartsWith("stoloto-rapido-", StringComparison.Ordinal))
            return File.ReadAllBytes(FortuneCollector.PayloadPath(@"Calculators\Lottery\" + name));

        using (var file = File.OpenRead(FortuneCollector.PayloadPath(@"Calculators\Lottery\stoloto-assets.zip")))
        using (var resources = new System.IO.Compression.ZipArchive(file, System.IO.Compression.ZipArchiveMode.Read))
        {
            var entry = resources.GetEntry(name);
            if (entry == null || entry.Length <= 0 || entry.Length > 4 * 1024 * 1024)
                throw new InvalidDataException("Недоступен ресурс калькулятора " + name);
            using (var input = entry.Open())
            using (var buffer = new BinaryReader(input))
            {
                var bytes = buffer.ReadBytes((int)entry.Length);
                if (bytes.Length != entry.Length) throw new EndOfStreamException(name);
                return bytes;
            }
        }
    }

    private async void HandleRequest(object sender, CoreWebView2WebResourceRequestedEventArgs args)
    {
        var core = (CoreWebView2)sender;
        var engine = core.Environment;
        var deferral = args.GetDeferral();
        try
        {
            Uri uri;
            if (!Uri.TryCreate(args.Request.Uri, UriKind.Absolute, out uri) || !IsLocal(uri))
            {
                args.Response = Response(engine, 403, "", "text/plain; charset=utf-8");
                return;
            }
            if (uri.AbsolutePath == "/favicon.ico")
            {
                args.Response = Response(engine, 204, "", "text/plain; charset=utf-8");
                return;
            }
            string contentType;
            if (Assets.TryGetValue(uri.AbsolutePath, out contentType))
            {
                if (args.Request.Method != "GET" && args.Request.Method != "HEAD")
                {
                    args.Response = Response(engine, 405, "", "text/plain; charset=utf-8");
                    return;
                }
                var bytes = args.Request.Method == "HEAD" ? new byte[0] : ReadAsset(uri.AbsolutePath.Substring(1));
                args.Response = Response(engine, 200, bytes, contentType);
                return;
            }
            if (IsOffline(game) || (uri.AbsolutePath != "/api/archive" && uri.AbsolutePath != "/api/refresh" &&
                uri.AbsolutePath != "/api/settlements"))
            {
                args.Response = Response(engine, 404, "", "text/plain; charset=utf-8");
                return;
            }
            string activeGame = uri.Query == "?game=" + game ? ArchiveKey(game) : "";
            string method = args.Request.Method;
            if (method == "POST" && !(args.Request.Headers.GetHeader("Content-Type") ?? "")
                .StartsWith("application/json", StringComparison.OrdinalIgnoreCase))
            {
                args.Response = Response(engine, 415, "{\"error\":\"Ожидается запрос JSON.\"}", "application/json; charset=utf-8");
                return;
            }
            string body = method == "POST" ? ReadPost(args.Request.Content) : "";
            var result = IsStoloto(game)
                ? await stoloto.HandleAsync(method, uri.AbsolutePath, activeGame, body, lifetime.Token)
                : await archive.HandleAsync(method, uri.AbsolutePath, activeGame, body, lifetime.Token);
            if (!lifetime.IsCancellationRequested)
                args.Response = Response(engine, result.StatusCode, result.Json, "application/json; charset=utf-8");
        }
        catch (OperationCanceledException) { }
        catch (Exception error)
        {
            if (!lifetime.IsCancellationRequested)
                args.Response = Response(engine, error is InvalidDataException ? 400 : 500,
                    WebViewConfiguration.CreateSerializer().Serialize(new { error = error.Message }),
                    "application/json; charset=utf-8");
        }
        finally
        {
            try { deferral.Complete(); }
            catch (System.Runtime.InteropServices.COMException) { }
            catch (ObjectDisposedException) { }
        }
    }

    private static string ReadPost(Stream content)
    {
        if (content == null) return "";
        var buffer = new byte[1024];
        using (var body = new MemoryStream())
        {
            int count;
            while ((count = content.Read(buffer, 0, buffer.Length)) > 0)
            {
                if (body.Length + count > 8192) throw new InvalidDataException("Слишком большой запрос.");
                body.Write(buffer, 0, count);
            }
            return Encoding.UTF8.GetString(body.ToArray());
        }
    }

    private static CoreWebView2WebResourceResponse Response(CoreWebView2Environment engine, int status, string text, string type)
    {
        return Response(engine, status, Encoding.UTF8.GetBytes(text), type);
    }

    private static CoreWebView2WebResourceResponse Response(CoreWebView2Environment engine, int status, byte[] bytes, string type)
    {
        string reason = status == 200 ? "OK" : status == 204 ? "No Content" : status == 404 ? "Not Found" :
            status == 405 ? "Method Not Allowed" : status == 409 ? "Conflict" : status == 415 ? "Unsupported Media Type" :
            status == 403 ? "Forbidden" : status >= 500 ? "Internal Server Error" : "Bad Request";
        return engine.CreateWebResourceResponse(new MemoryStream(bytes, false), status, reason,
            "Content-Type: " + type + "\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n" +
            "Referrer-Policy: no-referrer\r\nContent-Security-Policy: " + ContentPolicy);
    }

    internal void RefreshArchive()
    {
        if (!IsDisposed && view.CoreWebView2 != null) view.CoreWebView2.Reload();
    }

    internal async Task ShowLiveArchiveStatusAsync(object status)
    {
        if (IsDisposed || lifetime.IsCancellationRequested || !ready.Task.IsCompleted || view.CoreWebView2 == null) return;
        string payload = WebViewConfiguration.CreateSerializer().Serialize(status);
        await WebViewConfiguration.WithTimeout(view.CoreWebView2.ExecuteScriptAsync(
            "window.dispatchEvent(new CustomEvent('fortune-lottery-live',{detail:" + payload + "}))"),
            TimeSpan.FromSeconds(10), lifetime.Token);
    }

    internal async Task<int> VerifyLiveArchiveAsync(int expected, int count, int cycle)
    {
        var core = view.CoreWebView2;
        var deadline = DateTime.UtcNow.AddSeconds(35);
        while (DateTime.UtcNow < deadline)
        {
            string value = await WebViewConfiguration.WithTimeout(core.ExecuteScriptAsync(
                "(() => {const a=document.querySelector('#archive-state'), s=document.querySelector('#lottery-live-status');" +
                "return s?.dataset.checked==='true' && Number(s.dataset.cycle)>=" + cycle +
                " && Number(a?.dataset.count)>=" + count + " ? Number(a.dataset.latest) : 0;})()"),
                TimeSpan.FromSeconds(10), lifetime.Token);
            int last;
            if (Int32.TryParse(value, out last) && last >= expected) return last;
            await Task.Delay(150, lifetime.Token);
        }
        throw new TimeoutException("Открытый калькулятор не отобразил результат фоновой сверки.");
    }

    private async Task<object> VerifyEightAsync()
    {
        const string probe = @"(() => {
            const status = document.querySelector('#archive-status')?.dataset.state;
            if (status === 'error') return {error: document.querySelector('#archive-status').textContent};
            if (status !== 'ready') return null;
            const count = Number(document.querySelector('#archive-count')?.dataset.value);
            const last = Number(document.querySelector('#latest-draw')?.dataset.drawId);
            const visible = Boolean(document.querySelector('#archive-rows tr[data-draw-id]'));
            const tabs = ['archive','sets','generator','stats','help'].every(id => document.getElementById('tab-' + id));
            return visible && count && last ? {game: document.body.dataset.game, count, last, tabs} : null;
        })()";
        var deadline = DateTime.UtcNow.AddSeconds(55);
        while (DateTime.UtcNow < deadline)
        {
            string value = await WebViewConfiguration.WithTimeout(view.CoreWebView2.ExecuteScriptAsync(probe),
                TimeSpan.FromSeconds(10), lifetime.Token);
            if (value != "null")
            {
                var info = WebViewConfiguration.CreateSerializer().Deserialize<Dictionary<string, object>>(value);
                if (info.ContainsKey("error")) throw new IOException(Convert.ToString(info["error"]));
                if (Convert.ToString(info["game"]) != game || !Convert.ToBoolean(info["tabs"]) ||
                    Convert.ToInt32(info["count"]) < 1 || Convert.ToInt32(info["last"]) < Convert.ToInt32(info["count"]))
                    throw new InvalidDataException("Проверка вкладок и тиражей не пройдена: " + GameTitle(game));
                await VerifyEightActionsAsync();
                info["savedAndChecked"] = true;
                info["generatorAndHelp"] = true;
                return info;
            }
            await Task.Delay(150, lifetime.Token);
        }
        throw new TimeoutException("В окне нет тиражей: " + GameTitle(game));
    }

    // Only the isolated verification profile reaches this routine.
    private async Task VerifyEightActionsAsync()
    {
        const string script = @"window.__eightCheck = null;
(async () => {
    const get = id => document.getElementById(id);
    const assert = (condition, name) => { if (!condition) throw new Error(name); };
    const tab = async name => {
        get('tab-' + name).click();
        for (let i=0; i<100 && get('panel-' + name).hidden; i++) await new Promise(resolve => setTimeout(resolve, 30));
        assert(!get('panel-' + name).hidden, 'tab ' + name);
    };
    const key = 'fortune.eights.v1.' + document.body.dataset.game;
    const saved = localStorage.getItem(key);
    try {
        await tab('help');
        assert(get('panel-help').querySelectorAll('details[data-help-topic]').length >= 5, 'help');
        await tab('generator');
        const generator = get('generator-form').elements;
        generator.includeMain.value = '1 3';
        generator.count.value = '2';
        generator.seed.value = 'test-' + document.body.dataset.game;
        get('generate').click();
        assert(get('generated-sets').children.length === 2, 'generator');
        get('save-generated').click();
        const lines = JSON.parse(localStorage.getItem(key) || '[]');
        assert(lines.length >= 2 && lines.slice(-2).every(t => t.main.includes(1) && t.main.includes(3)), 'storage');
        await tab('sets');
        get('archive-period').value = '100';
        get('archive-period').dispatchEvent(new Event('change'));
        get('run-check').click();
        assert(!get('report').hidden && get('report').querySelector('table'), 'calculation');
        await tab('stats');
        assert(get('statistics').querySelectorAll('table').length >= 2, 'statistics');
        get('archive-period').value = 'all';
        get('archive-period').dispatchEvent(new Event('change'));
        await tab('archive');
    } finally {
        if (saved === null) localStorage.removeItem(key); else localStorage.setItem(key, saved);
    }
})().then(() => window.__eightCheck = 'ok', e => window.__eightCheck = String(e));";
        var core = view.CoreWebView2;
        await WebViewConfiguration.WithTimeout(core.ExecuteScriptAsync(script), TimeSpan.FromSeconds(10), lifetime.Token);
        var deadline = DateTime.UtcNow.AddSeconds(25);
        while (DateTime.UtcNow < deadline)
        {
            string answer = await WebViewConfiguration.WithTimeout(core.ExecuteScriptAsync("window.__eightCheck"),
                TimeSpan.FromSeconds(10), lifetime.Token);
            if (answer == "\"ok\"") return;
            if (answer != "null") throw new InvalidDataException(GameTitle(game) + ": " + answer);
            await Task.Delay(120, lifetime.Token);
        }
        throw new TimeoutException("Не завершилась проверка вкладок: " + GameTitle(game));
    }

    private async Task CaptureTop3Async(string directory, string name)
    {
        await Task.Delay(250, lifetime.Token);
        using (var stream = File.Create(Path.Combine(directory, "top3-" + name + ".png")))
            await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, stream);
    }

    // Only VerifyAsync uses these probes, in the isolated verification profile.
    // Replay the local snapshot for the journal POST without changing the real
    // HTTP handler. The live test checks the remote feed separately afterwards.
    private string ForecastVerification(string probe)
    {
        // WebView2 returns immediately for a Promise. Poll one in-flight probe
        // until its result is ready instead of replaying clicks on each poll.
        return @"(() => {
            const key='__fortuneForecastVerification';
            if(window[key]) {
                const result=window[key].result;
                if(result!==null)delete window[key];
                return result;
            }
            const state=window[key]={result:null};
            async function verifySave() {
                const original=window.fetch;
                let posts=0;
                window.fetch=async (input,init)=>{
                    const url=new URL(input,location.href);
                    if(url.origin!==location.origin || url.pathname!=='/api/refresh' ||
                        url.search!=='?game=" + game + @"' || init?.method!=='POST')
                        throw new Error('Unexpected verification request');
                    posts++;
                    url.pathname='/api/archive';
                    const response=await original.call(window,url,{cache:'no-store'});
                    if(!response.ok)throw new Error('Local archive unavailable');
                    const {draws}=await response.json();
                    return new Response(JSON.stringify({draws,updatedAt:new Date().toISOString(),added:0,verified:true}),
                        {headers:{'Content-Type':'application/json'}});
                };
                try {
                    const button=document.getElementById('save-prediction');
                    button.click();
                    button.click();
                    const until=Date.now()+10000;
                    while(!document.querySelector('#journal [data-record]')) {
                        const flash=document.getElementById('flash');
                        if(flash && !flash.hidden && flash.textContent.includes('уже') && posts===1) {
                            document.getElementById('tab-log').click();
                        } else if(flash && !flash.hidden && flash.classList.contains('bad')) {
                            throw new Error(flash.textContent);
                        }
                        if(Date.now()>until)throw new Error('Journal timeout: '+flash?.textContent);
                        await new Promise(resolve=>setTimeout(resolve,25));
                    }
                    if(posts!==1)throw new Error('Expected one verification POST, got '+posts);
                } finally {window.fetch=original;}
            }
            (" + probe + @").then(value=>{
                if(value===null)delete window[key];
                else state.result=value;
            },error=>{state.result={error:String(error)};});
            return null;
        })()";
    }

    private async Task<object> VerifyTop3Async(string directory)
    {
        const string probe = @"(async () => {
            const el = id => document.getElementById(id);
            if (el('archive-status')?.dataset.state === 'error') return {error: el('warning').textContent};
            if (el('archive-status')?.dataset.state !== 'ready') return null;
            try {
                const check = (v, name) => {if (!v) throw new Error(name)};
                const change = (id, value, type = 'change') => {
                    el(id).value=value;
                    el(id).dispatchEvent(new Event(type,{bubbles:true}));
                };
                const count=Number(el('archive-state').dataset.count);
                const last=Number(el('archive-state').dataset.latest);
                check(count>=300 && last>=267756 && document.querySelectorAll('.bar').length===28,'sums');
                const marks = [...document.querySelectorAll('header .brand img')];
                if(marks.some(img=>!img.complete))return null;
                check(marks.length===2 && marks.every(img=>img.naturalWidth>0 && img.naturalHeight>0),'local logos');
                const initialTheme=document.documentElement.dataset.theme;
                el('theme').click();
                check(initialTheme!==document.documentElement.dataset.theme &&
                    localStorage.getItem('fc.stoloto.top3.v1.theme')===document.documentElement.dataset.theme,'theme');
                el('theme').click();
                check(initialTheme===document.documentElement.dataset.theme,'restore theme');
                document.querySelector('.bar[data-event=sum_14]').click();
                check(el('detail').textContent.includes('14'),'sum detail');
                el('tab-forecast').click();
                check(el('event-choice').value==='sum_14','selection');
                const tested=Number(el('test-count').dataset.count);
                check(tested>0 && tested<=250 && el('backtest').tBodies[0].rows.length===5,'backtest');
                change('horizon',3);
                change('method','exact');
                const forecast=el('prediction').textContent;
                check(/^[0-9]{3}$/.test(forecast),'forecast');
                await verifySave();
                if(!el('journal'))el('tab-log').click();
                check(el('journal').textContent.includes(String(last+1)) &&
                    el('journal').textContent.includes(forecast),'journal');
                document.querySelector('[data-record]').click();
                check(document.querySelectorAll('.series tbody tr').length===3,'journal details');
                el('tab-sets').click();
                change('digits','007','input');
                el('digits-form').requestSubmit();
                check(el('combination').textContent.startsWith('007'),'zeros');
                change('ticket-mode','combo');
                check(el('ticket-mode').value==='combo','modes');
                document.querySelector('[data-action=save-set]').click();
                check(el('saved-sets').textContent.includes('007'),'save triple');
                check(JSON.parse(localStorage.getItem('fc.stoloto.top3.v1.sets')).includes('007') &&
                    JSON.parse(localStorage.getItem('fc.stoloto.top3.v1.journal')).some(x=>x.start===last+1 && x.value===forecast),'storage');
                el('tab-archive').click();
                change('search',String(last),'input');
                check(el('archive-rows').tBodies[0].rows.length===1 && el('archive-rows').textContent.includes(String(last)),'search');
                document.querySelector('[data-action=clear-query]').click();
                change('period','ids');
                change('from',last-49);
                change('to',last-1);
                el('tab-forecast').click();
                check(!el('save-prediction'),'no hindsight');
                change('period','300');
                change('horizon',5);
                change('method','frequent');
                el('tab-help').click();
                check(document.querySelectorAll('.steps h3').length>=5,'help');
                el('tab-stats').click();
                document.querySelector('.bar[data-event=sum_13]').click();
                return {game:document.body.dataset.game,count,last,tested,forecast,verified:['logos','theme','analysis','forecast','journal','007','combo','search','period','help']};
            } catch(e) {return {error:String(e)};}
        })()";
        var script = ForecastVerification(probe);
        var deadline = DateTime.UtcNow.AddSeconds(35);
        while (DateTime.UtcNow < deadline)
        {
            string value = await WebViewConfiguration.WithTimeout(view.CoreWebView2.ExecuteScriptAsync(script),
                TimeSpan.FromSeconds(10), lifetime.Token);
            if (value != "null")
            {
                var info = WebViewConfiguration.CreateSerializer().Deserialize<Dictionary<string, object>>(value);
                if (info.ContainsKey("error")) throw new InvalidDataException("Топ-3: " + info["error"]);
                if (directory != null)
                {
                    foreach (string tab in new[] { "forecast", "sets", "stats" })
                    {
                        await view.CoreWebView2.ExecuteScriptAsync("document.getElementById('tab-" + tab + "').click()");
                        await CaptureTop3Async(directory, tab);
                    }
                    await view.CoreWebView2.ExecuteScriptAsync("document.getElementById('theme').click()");
                    await CaptureTop3Async(directory, "alternate");
                    await view.CoreWebView2.ExecuteScriptAsync("document.getElementById('theme').click()");
                    Size original = Size;
                    try
                    {
                        Width = MinimumSize.Width;
                        await CaptureTop3Async(directory, "compact");
                        const string narrow = @"(() => {
                            for (const tab of document.querySelectorAll('nav [data-tab]')) {
                                tab.click();
                                const graph=document.querySelector('.chart');
                                if (graph && graph.scrollWidth>graph.parentElement.clientWidth+1) return 'chart';
                                if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)
                                    return tab.dataset.tab;
                            }
                            document.getElementById('tab-stats').click();
                            return true;
                        })()";
                        string fit = await view.CoreWebView2.ExecuteScriptAsync(narrow);
                        if (fit != "true") throw new InvalidDataException("Топ-3, ширина окна: " + fit);
                    }
                    finally { Size = original; }
                }
                return info;
            }
            await Task.Delay(150, lifetime.Token);
        }
        throw new TimeoutException("В окне «Топ-3» нет тиражей.");
    }

    private async Task<object> VerifyAllAsync(string directory)
    {
        const string probe = @"(async () => {
            const el = id => document.getElementById(id);
            if (el('archive-status')?.dataset.state === 'error') return {error: el('warning').textContent};
            if (el('archive-status')?.dataset.state !== 'ready') return null;
            try {
                const check = (v, name) => {if (!v) throw new Error(name)};
                const change = (id, value, type = 'change') => {
                    el(id).value=value;
                    el(id).dispatchEvent(new Event(type,{bubbles:true}));
                };
                const count=Number(el('archive-state').dataset.count);
                const last=Number(el('archive-state').dataset.latest);
                check(document.body.dataset.game==='stolotoall' && count>=300 && last>=181086,'archive');
                const nodes = selector => [...document.querySelectorAll(selector)];
                const action = name => document.querySelector('button[data-action='+name+']');
                const stored = key => JSON.parse(localStorage.getItem('fc.stoloto.all.v1.'+key)||'[]');
                const valid = a => a.length===12 && new Set(a).size===12 && a.every(x=>Number.isInteger(x)&&x>=1&&x<=24);
                const same = (a,b) => valid(a) && valid(b) && a.every(x=>b.includes(x));
                const inverse = (a,b) => valid(a) && valid(b) && a.every(x=>!b.includes(x));
                const prediction = () => nodes('#prediction b').map(b=>Number(b.textContent));
                const picked = () => nodes('[data-pick][aria-pressed=true]').map(b=>Number(b.dataset.pick));
                check(nodes('.heat .cell').length===24,'24 numbers');
                const marks = [...document.querySelectorAll('header .brand img')];
                if(marks.some(img=>!img.complete))return null;
                check(marks.length===2 && marks.every(img=>img.naturalWidth>0 && img.naturalHeight>0),'local logos');
                const initialTheme=document.documentElement.dataset.theme;
                el('theme').click();
                check(initialTheme!==document.documentElement.dataset.theme &&
                    localStorage.getItem('fc.stoloto.all.v1.theme')===document.documentElement.dataset.theme,'theme');
                el('theme').click();
                check(initialTheme===document.documentElement.dataset.theme,'restore theme');
                document.querySelector('.heat .cell[data-event=number_14]').click();
                check(el('detail').textContent.includes('Число 14'),'number details');
                el('tab-forecast').click();
                const tested=Number(el('test-count').dataset.count);
                check(el('period').value==='300' && el('window-size').value==='50' && tested===250 &&
                    el('backtest').tBodies[0].rows.length===4,'backtest 300/50');
                change('horizon',3);
                const forecast=prediction();
                check(valid(forecast),'forecast');
                change('method','inverse');
                check(inverse(forecast,prediction()),'inverse forecast');
                change('method','frequent');
                check(same(forecast,prediction()),'restore forecast');
                await verifySave();
                if(!el('journal'))el('tab-log').click();
                const row=stored('journal').find(x=>x.start===last+1 && x.horizon===3 && x.window===50 &&
                    x.method==='frequent' && same(x.numbers,forecast));
                check(row && el('journal').textContent.includes(row.numbers.join(' ')),'journal');
                const record=nodes('#journal button[data-record]').find(b=>b.textContent.includes(String(last+1)) &&
                    b.textContent.includes(String(last+3)) && b.closest('tr').textContent.includes(row.numbers.join(' ')));
                check(record,'journal range');
                record.click();
                check(nodes('.series tbody tr').length===3,'journal details');
                el('tab-forecast').click();
                action('forecast-set').click();
                check(nodes('[data-pick]').length===24 && same(forecast,picked()),'forecast to sets');
                action('invert').click();
                const inverted=picked();
                check(inverse(forecast,inverted),'inverse set');
                check(nodes('#distribution tbody tr').length===13,'distribution');
                if(!action('save-set').disabled)action('save-set').click();
                check(action('save-set').disabled && el('saved-sets').textContent.includes(inverted.join(' ')) &&
                    stored('sets').some(x=>same(x,inverted)),'saved set and duplicate guard');
                el('tab-archive').click();
                change('search',String(last),'input');
                const found=nodes('#archive-rows tr[data-draw-id]');
                check(found.length===1 && Number(found[0].dataset.drawId)===last,'search');
                action('clear-query').click();
                check(!el('search').value && nodes('#archive-rows tr[data-draw-id]').length>1,'clear search');
                change('period','ids');
                change('from',last-60);
                change('to',last-1);
                el('tab-forecast').click();
                check(valid(prediction()) && !el('save-prediction') &&
                    Number(el('test-count').dataset.count)===10,'no hindsight');
                change('period','300');
                change('horizon',5);
                check(el('save-prediction') && Number(el('test-count').dataset.count)===250,'restore period');
                el('tab-help').click();
                check(el('toolbar').hidden && el('content').textContent.trim().length>200,'help');
                el('tab-stats').click();
                document.querySelector('.heat .cell[data-event=number_14]').click();
                document.activeElement?.blur();
                return {game:document.body.dataset.game,count,last,tested,forecast,verified:['logos','theme','analysis','forecast','backtest','journal','sets','inverse','distribution','search','period','help']};
            } catch(e) {return {error:String(e)};}
        })()";
        return await VerifyNumberPageAsync(directory, probe, "all");
    }

    private async Task<object> VerifySixAsync(string directory)
    {
        const string probe = @"(async () => {
            const el = id => document.getElementById(id);
            if (el('archive-status')?.dataset.state === 'error') return {error:el('warning').textContent};
            if (el('archive-status')?.dataset.state !== 'ready') return null;
            try {
                const check=(v,name)=>{if(!v)throw new Error(name)};
                const change=(id,value,type='change')=>{
                    el(id).value=value;
                    el(id).dispatchEvent(new Event(type,{bubbles:true}));
                };
                const nodes=selector=>[...document.querySelectorAll(selector)];
                const action=name=>document.querySelector('button[data-action='+name+']');
                const stored=key=>JSON.parse(localStorage.getItem('fc.stoloto.six.v1.'+key)||'[]');
                const count=Number(el('archive-state').dataset.count),last=Number(el('archive-state').dataset.latest);
                const valid=a=>a.length===6 && new Set(a).size===6 && a.every(x=>Number.isInteger(x)&&x>=1&&x<=45);
                check(document.body.dataset.game==='stolotosix' && count>=15000 && last>=19768,'archive');
                const marks=nodes('header img');
                if(marks.some(img=>!img.complete))return null;
                check(marks.length===2 && marks.every(img=>img.naturalWidth>0),'local logos');
                const theme=document.documentElement.dataset.theme;
                el('theme').click();
                check(theme!==document.documentElement.dataset.theme,'theme');
                el('theme').click();
                check(nodes('.heat .cell').length===45 && nodes('#events tbody tr').length===45,'45 numbers');
                document.querySelector('[data-group=sums]').click();
                check(nodes('#events tbody tr').length===235,'possible sums');
                document.querySelector('[data-group=adjacent]').click();
                check(nodes('#events tbody tr').length===6,'adjacent numbers');
                document.querySelector('[data-group=numbers]').click();
                change('horizon',3);
                el('tab-forecast').click();
                const tested=Number(el('test-count').dataset.count);
                check(tested===250,'history window');
                for(const method of ['rare','overdue','frequent']){
                    change('method',method);
                    check(valid(nodes('#prediction b').map(b=>Number(b.textContent))),'prediction '+method);
                }
                const forecast=nodes('#prediction b').map(b=>Number(b.textContent));
                change('test-mode','archive');
                check(el('test-mode').value==='archive' && nodes('#backtest tbody tr').length>=3,'historic tariffs');
                change('test-mode','model');
                await verifySave();
                check(el('journal') && stored('journal').some(row=>row.start===last+1 && row.horizon===3 &&
                    row.numbers.join()===forecast.join()),'journal');
                el('tab-sets').click();
                action('clear-set').click();
                const picks=[1,2,13,33,40,45];
                for(const n of picks)document.querySelector('[data-pick=\u0022'+n+'\u0022]').click();
                check(nodes('#distribution tbody tr').length===7,'0..6 matches');
                if(!action('save-set').disabled)action('save-set').click();
                check(el('saved-sets') && action('save-set').disabled,'saved set');
                change('system-main',7);
                check(el('system-summary').dataset.lines==='7' && el('system-summary').dataset.cost==='490','7 numbers');
                change('system-main',21);
                check(el('system-summary').dataset.lines==='54264','21 numbers');
                change('system-main',6);
                el('tab-archive').click();
                change('search',String(last),'input');
                const hits=nodes('#archive-rows [data-draw-id]');
                check(hits.length===1 && Number(hits[0].dataset.drawId)===last,'search');
                action('clear-query').click();
                for(const period of ['latest-price','latest-rules']){
                    change('period',period);
                    check(el('selection').textContent.includes(last),'latest period '+period);
                }
                change('period','300');
                el('tab-help').click();
                check(el('content').innerText.length>250,'help');
                change('horizon',5);
                el('tab-stats').click();
                return {game:'stolotosix',count,last,tested,forecast,verified:['logos','theme','analysis','sums','adjacent','forecast','historical','journal','sets','distribution','system','search','period','help']};
            } catch(e) {return {error:String(e)};}
        })()";
        return await VerifyNumberPageAsync(directory, probe, "six");
    }

    private async Task<object> VerifySportAsync(string directory)
    {
        string prefix = game.Substring("stoloto".Length);
        string probe = @"(async () => {
            const prefix = '" + prefix + @"', seven = prefix==='seven', mini = prefix==='mini';
            const el = id => document.getElementById(id);
            if (el('archive-status')?.dataset.state === 'error') return {error:el('warning').textContent};
            if (el('archive-status')?.dataset.state !== 'ready') return null;
            try {
                const check=(v,name)=>{if(!v)throw new Error(name)};
                const change=(id,value,type='change')=>{
                    el(id).value=value;
                    el(id).dispatchEvent(new Event(type,{bubbles:true}));
                };
                const nodes=selector=>[...document.querySelectorAll(selector)];
                const action=name=>document.querySelector('button[data-action='+name+']');
                const stored=key=>JSON.parse(localStorage.getItem('fc.stoloto.'+prefix+'.v1.'+key)||'[]');
                const count=Number(el('archive-state').dataset.count),last=Number(el('archive-state').dataset.latest);
                const plus=prefix==='sixplus'||prefix==='fiveplus', big=prefix==='bigsport';
                const challenge=prefix==='challenge', hunt=prefix==='hunt'||challenge;
                const [size,range,extras,extraRange,sums,outcomes,minRows,minId]={
                    four:[4,20,4,20,65,15,15000,17014],mini:[4,20,4,20,65,15,7091,7091],
                    seven:[7,49,0,0,295,8,15000,24762],sixplus:[6,45,1,4,235,14,12789,12789],
                    fiveplus:[5,36,1,4,156,12,15000,171756],bigsport:[5,50,2,10,226,18,3556,3556],
                    hunt:[4,20,4,20,65,15,15000,50181],challenge:[2,26,2,26,49,9,15000,347109]
                }[prefix];
                const field=(a,n,max)=>a.length===n&&new Set(a).size===n&&a.every(x=>Number.isInteger(x)&&x>=1&&x<=max);
                const valid=a=>field(a.slice(0,size),size,range)&&field(a.slice(size),extras,extraRange);
                check(document.body.dataset.game==='stoloto'+prefix && count>=minRows && last>=minId,'archive');
                check(valid(nodes('#latest-digits b').map(b=>Number(b.textContent))),'last draw');
                const marks=nodes('header img');
                if(marks.some(img=>!img.complete))return null;
                check(marks.length===2 && marks.every(img=>img.naturalWidth>0),'local logos');
                const theme=document.documentElement.dataset.theme;
                el('theme').click();
                check(theme!==document.documentElement.dataset.theme,'theme');
                el('theme').click();
                check(nodes('.heat .cell').length===(range+extraRange) && nodes('#events tbody tr').length===range,'numbers');
                document.querySelector('[data-group=sums]').click();
                check(nodes('#events tbody tr').length===sums,'possible sums');
                document.querySelector(seven?'[data-group=adjacent]':plus?'[data-group=bonuses]':'[data-group=second]').click();
                check(nodes('#events tbody tr').length===(seven?7:extraRange),'adjacent or second field');
                if(hunt){
                    document.querySelector('[data-group=allSums]').click();
                    check(nodes('#events tbody tr').length===sums*2-1,'combined sums');
                    document.querySelector('[data-group=overlap]').click();
                    check(nodes('#events tbody tr').length===size+1,'common numbers');
                }
                document.querySelector('[data-group=numbers]').click();
                change('horizon',3);
                el('tab-forecast').click();
                const tested=Number(el('test-count').dataset.count);
                check(tested===250,'history window');
                for(const method of ['rare','overdue','frequent']){
                    change('method',method);
                    check(valid(nodes('#prediction b').map(b=>Number(b.textContent))),'prediction '+method);
                }
                const forecast=nodes('#prediction b').map(b=>Number(b.textContent));
                if(hunt){
                    check(el('finance').value==='archive' && el('window-size').value==='50','archive comparison');
                    change('finance','model');
                    if(challenge) check(el('multiplier')?.value==='1','multiplier');
                    change('finance','archive');
                    check(nodes('#backtest tbody tr').length===3,'historical payouts');
                    if(last===minId)check(forecast.join()===(challenge?'4,16,6,26':'4,5,14,20,9,11,13,17'),'reference forecast');
                }
                if(seven||plus)change('test-mode','archive');
                check(nodes('#backtest tbody tr').length>=3,'historic tariffs');
                if(seven||plus)change('test-mode','model');
                await verifySave();
                check(el('journal') && stored('journal').some(row=>row.start===last+1 && row.horizon===3 &&
                    (seven?row.numbers:row.numbers.concat(plus?row.bonus:row.second)).join()===forecast.join()),'journal');
                el('tab-sets').click();
                action('clear-set').click();
                for(const n of (seven?[1,2,13,33,40,47,49]:Array.from({length:size},(_,i)=>i+1)))nodes('[data-pick]')[n-1].click();
                if(plus)nodes('[data-bonus]')[0].click();
                else if(!seven)for(const n of (big?[1,10]:challenge?[5,6]:[5,6,7,8]))nodes('[data-second]')[n-1].click();
                check(nodes('#distribution tbody tr').length===outcomes,'distribution');
                if(!action('save-set').disabled)action('save-set').click();
                check(el('saved-sets') && action('save-set').disabled,'saved set');
                const system=()=>el('system-summary').dataset;
                if(seven){
                    change('system-main',8);
                    check(system().lines==='8' && system().cost==='320','8 numbers');
                    change('system-main',19);
                    check(system().lines==='50388','19 numbers');
                    change('system-main',7);
                }else if(hunt){
                    change('system-main',size+1);
                    change('system-second',size+1);
                    check(system().lines===(challenge?'9':'25') && system().cost===(challenge?'180':'3750'),'expanded hunt ticket');
                    change('system-main',size);
                    change('system-second',size);
                    if(challenge){
                        const sets=stored('sets'), log=stored('journal');
                        change('design','simple');
                        check(document.body.dataset.design==='simple' && el('rules-link').pathname==='/dvazhdydva/rules' &&
                            document.querySelector('header .game-logo').src.endsWith('/stolotochallenge-simple-logo.png'),'second design');
                        check(el('saved-sets') && action('save-set').disabled && sets.length &&
                            JSON.stringify(stored('sets'))===JSON.stringify(sets) && JSON.stringify(stored('journal'))===JSON.stringify(log),
                            'shared saved sets and journal');
                        change('design','challenge');
                        check(document.body.dataset.design==='challenge' && el('archive-link').pathname==='/dvazhdydva/archive','restore design');
                    }
                }else if(plus||big){
                    change('system-main',size+1);
                    const secondId=plus?'system-bonus':'system-second';
                    change(secondId,extras+1);
                    const lines=big?18:2*(size+1),price=big?30:size===6?100:75;
                    check(Number(system().lines)===lines && Number(system().cost)===lines*price,'expanded ticket');
                    change('system-main',size);
                    change(secondId,extras);
                }else{
                    change('system-main',5);
                    change('system-second',5);
                    check(system().lines==='25' && system().cost===(mini?'2000':'7500'),'5+5');
                    change('system-main',4);
                    change('system-second',4);
                }
                el('tab-archive').click();
                change('search',String(last),'input');
                const hits=nodes('#archive-rows [data-draw-id]');
                check(hits.length===1 && Number(hits[0].dataset.drawId)===last,'search');
                action('clear-query').click();
                for(const period of ['latest-price','latest-rules']){
                    change('period',period);
                    check(el('selection').textContent.includes(last),'latest period '+period);
                }
                if(seven){
                    change('period','previous');
                    check(el('selection').textContent.includes('24175'),'previous series');
                    change('period','current');
                    check(el('selection').textContent.includes('24176'),'current series');
                }
                change('period','300');
                el('tab-help').click();
                check(el('content').innerText.length>250,'help');
                change('horizon',5);
                el('tab-stats').click();
                return {game:'stoloto'+prefix,count,last,tested,forecast,verified:['logos','theme','analysis','sums',...(challenge?['design','shared journal']:[]),seven?'adjacent':'second','forecast','historical','journal','sets','distribution','system','search','period','help']};
            } catch(e) {return {error:String(e)};}
        })()";
        return await VerifyNumberPageAsync(directory, probe, prefix);
    }

    private async Task<object> VerifyShortHistoryAsync(string directory)
    {
        string prefix = game.Substring("stoloto".Length);
        string probe = @"(async () => {
            const prefix='" + prefix + @"',base='" + ArchiveKey(game).Substring("stoloto".Length) + @"';
            const moment=base==='moment',alfa=base==='alfa';
            const el=id=>document.getElementById(id);
            if(el('archive-status')?.dataset.state==='error')return {error:el('warning').textContent};
            if(el('archive-status')?.dataset.state!=='ready')return null;
            try {
                const check=(v,name)=>{if(!v)throw new Error(name)};
                const change=(id,value,type='change')=>{
                    el(id).value=value;
                    el(id).dispatchEvent(new Event(type,{bubbles:true}));
                };
                const nodes=selector=>[...document.querySelectorAll(selector)];
                const action=name=>document.querySelector('button[data-action='+name+']');
                const stored=key=>JSON.parse(localStorage.getItem('fc.stoloto.'+prefix+'.v1.'+key)||'[]');
                const count=Number(el('archive-state').dataset.count),last=Number(el('archive-state').dataset.latest);
                const [size,range,other,extraRange,minRows,history,outcomes,price]={
                    moment:[8,20,1,4,217,50,18,7],alfa:[4,20,4,20,8,3,15,250],lite:[5,36,0,0,44,10,6,200]
                }[base];
                const field=(a,n,max)=>a.length===n && new Set(a).size===n && a.every(x=>Number.isInteger(x)&&x>=1&&x<=max);
                const valid=a=>field(a.slice(0,size),size,range) && field(a.slice(size),other,extraRange);
                const balls=id=>nodes('#'+id+' b').map(b=>Number(b.textContent));
                check(document.body.dataset.game==='stoloto'+prefix && count>=minRows && last>=minRows,'archive');
                check(valid(balls('latest-digits')),'published fields');
                const marks=nodes('header img');
                if(marks.some(img=>!img.complete))return null;
                check(marks.length===2 && marks.every(img=>img.naturalWidth>0),'local logos');
                if(prefix!==base)check(marks.some(img=>img.src.endsWith('/stoloto'+prefix+'-logo.png')),'brand logo');
                const theme=document.documentElement.dataset.theme;
                el('theme').click();
                check(theme!==document.documentElement.dataset.theme,'theme');
                el('theme').click();
                check(nodes('.heat .cell').length===range+extraRange,'number frequencies');
                if(moment){
                    document.querySelector('.heat .cell[data-event=bonus_1]').click();
                    check(el('detail').textContent.includes('25%'),'independent bonus');
                    document.querySelector('.heat .cell[data-event=number_7]').click();
                }else{
                    check(nodes('#events tbody tr').length===range,'field one');
                    document.querySelector('[data-group=sums]').click();
                    check(nodes('#events tbody tr').length===(alfa?65:156),'possible sums');
                    if(alfa){
                        document.querySelector('[data-group=second]').click();
                        check(nodes('#events tbody tr').length===20,'field two');
                    }
                    document.querySelector('[data-group=numbers]').click();
                }
                const period=el('period').value;
                check(period==='all','default period');
                change('horizon',3);
                el('tab-forecast').click();
                const tested=Number(el('test-count').dataset.count);
                const available=count;
                check(tested===available-history && Number(el('window-size').value)===history,'available history');
                if(!moment){
                    const shorter=alfa?2:5;
                    change('window-size',shorter);
                    check(Number(el('test-count').dataset.count)===available-shorter,'shorter history');
                    change('window-size',history);
                    change('finance','model');
                    check(nodes('#backtest tbody tr').length===3,'model comparison');
                    change('finance','archive');
                }
                check(nodes('#backtest tbody tr').length===3,'historical comparison');
                for(const method of ['rare','overdue','frequent']){
                    change('method',method);
                    check(valid(balls('prediction')),'prediction '+method);
                }
                const forecast=balls('prediction');
                if(!moment && last===minRows)check(forecast.join()===(alfa?'1,2,9,18,2,3,5,18':'7,8,17,27,33'),'reference forecast');
                await verifySave();
                if(!el('journal'))el('tab-log').click();
                check(el('journal') && stored('journal').some(row=>row.start===last+1 && row.horizon===3 &&
                    row.window===history && row.numbers.concat(moment?[row.bonus]:alfa?row.second:[]).join()===forecast.join()),'saved forecast');
                el('tab-sets').click();
                action('clear-set').click();
                for(let n=0;n<size;n++)nodes('[data-pick]')[n].click();
                if(moment)nodes('[data-bonus]')[0].click();
                if(alfa)for(let n=4;n<8;n++)nodes('[data-second]')[n].click();
                check(nodes('#distribution tbody tr').length===outcomes,'distribution');
                if(!action('save-set').disabled)action('save-set').click();
                check(el('saved-sets') && action('save-set').disabled,'saved set');
                if(moment){
                    change('series-multiplier',2);
                    change('series-count',3,'input');
                    check(Number(el('series-cost').textContent.replace(/[^0-9]/g,''))===6*price,'series cost');
                    change('series-count',1,'input');
                    change('series-multiplier',1);
                }else{
                    change('ticket-count',2);
                    change('draw-count',3);
                    check(Number(el('system-summary').dataset.cost)===6*price,'six tickets');
                    change('ticket-count',1);
                    change('draw-count',1);
                }
                el('tab-archive').click();
                change('search',String(last),'input');
                const hits=nodes('#archive-rows [data-draw-id]');
                check(hits.length===1 && Number(hits[0].dataset.drawId)===last,'search');
                action('clear-query').click();
                check(!el('search').value && nodes('#archive-rows [data-draw-id]').length>1,'clear search');
                el('tab-help').click();
                check(el('content').innerText.length>250,'help');
                change('horizon',5);
                el('tab-stats').click();
                return {game:'stoloto'+prefix,count,last,tested,forecast,verified:['logos','theme','analysis','forecast','historical',
                    'journal','sets','distribution','ticket cost','search','period','help',...(moment?['bonus']:['sums'])]};
            }catch(e){return {error:String(e)};}
        })()";
        return await VerifyNumberPageAsync(directory, probe, prefix);
    }

    private async Task<object> VerifyBingoArchiveAsync(string directory)
    {
        string prefix = game.Substring("stoloto".Length);
        string probe = @"(async () => {
 const prefix='" + prefix + @"',ring=prefix==='ring';
 const el=id=>document.getElementById(id);
 if(el('archive-status')?.dataset.state==='error')return {error:el('warning').textContent};
 if(el('archive-status')?.dataset.state!=='ready')return null;
 try {
  const check=(v,name)=>{if(!v)throw new Error(name)};
  const change=(id,value,type='change')=>{
   el(id).value=value;
   el(id).dispatchEvent(new Event(type,{bubbles:true}));
  };
  const nodes=selector=>[...document.querySelectorAll(selector)];
  const action=name=>document.querySelector('button[data-action='+name+']');
  const count=Number(el('archive-state').dataset.count),last=Number(el('archive-state').dataset.latest);
  const [size,range,minRows,minId,price]={russian:[30,90,1010,1901,150],home:[30,90,733,733,150],ring:[24,75,135,135,100]}[prefix==='driver'?'home':prefix];
  const field=(a,n)=>a.length===n && new Set(a).size===n && a.every(x=>Number.isInteger(x)&&x>=1&&x<=range);
  const balls=id=>nodes('#'+id+' b').map(b=>Number(b.textContent));
  check(document.body.dataset.game==='stoloto'+prefix && count>=minRows && last>=minId,'archive');
  const latest=balls('latest-digits');
  check(field(latest,latest.length) && (ring?latest.length>=15:latest.length<=60),'draw balls');
  if(!ring)check(el('latest-draw').innerText.includes(String(last)) &&
   (latest.length||el('latest-digits').innerText.includes('90')),'unplayed balls');
  const marks=nodes('header img');
  if(marks.some(img=>!img.complete))return null;
  check(marks.length===2 && marks.every(img=>img.naturalWidth>0),'logos');
  if(prefix==='driver')check(marks.some(img=>img.src.endsWith('/stolotodriver-logo.svg')),'brand logo');
  const theme=document.documentElement.dataset.theme;
  el('theme').click();
  check(theme!==document.documentElement.dataset.theme,'theme');
  el('theme').click();
  check(nodes('.heat .cell').length===range && nodes('#events tbody tr').length===range,'number frequencies');
  check(el('period').value===(ring?'all':'300'),'default period');
  change('horizon',3);
  el('tab-forecast').click();
  const tested=Number(el('test-count').dataset.count);
  check(tested===(ring?count-50:250) && el('window-size').value==='50','history window');
  for(const method of ['rare','overdue','frequent']){
   change('method',method);
   check(field(balls('prediction'),size),'prediction '+method);
  }
  const forecast=balls('prediction');
  if(ring){
   change('finance','fixed');
   check(el('finance').value==='fixed' && nodes('#backtest tbody tr').length===3,'fixed awards');
   change('finance','archive');
  }
  check(nodes('#backtest tbody tr').length===3,'historical comparison');
  await verifySave();
  check(nodes('#journal tbody tr').length>0,'journal');
  el('tab-sets').click();
  action('clear-set').click();
  check(Number(el('pick-count').dataset.count)===0 && nodes('[data-cell]').length===size,'clear ticket');
  action('fill-sample').click();
  check(Number(el('pick-count').dataset.count)===size,'sample ticket');
  if(ring){
   change('finance','fixed');
   check(el('finance').value==='fixed','ticket finance');
   change('finance','archive');
   change('multiplier',1);
  }else{
   action('clear-set').click();
   el('paste-panel').open=true;
   change('paste','1 21 41 61 81, 11 31 51 71 82, 2 12 32 52 72, 3 13 33 53 73, 4 22 42 62 83, 14 23 43 63 84','input');
   action('apply').click();
   check(Number(el('pick-count').dataset.count)===30,'paste ticket');
  }
  if(!action('save-set').disabled)action('save-set').click();
  check(nodes('#saved-sets tbody tr').length>0 && action('save-set').disabled,'saved set');
  const cost=()=>Number(el('system-summary').dataset.cost);
  change('ticket-count',1);
  change('draw-count',1);
  const unit=cost();
  check(unit>0 && (last!==minId||unit===price),'ticket price');
  change('ticket-count',2);
  change('draw-count',3);
  check(cost()===6*unit,'cost for six tickets');
  change('ticket-count',1);
  change('draw-count',1);
  el('tab-archive').click();
  change('search',String(last),'input');
  const hits=nodes('#archive-rows [data-draw-id]');
  check(hits.length===1 && Number(hits[0].dataset.drawId)===last,'search');
  check(el('length-filter') && el('round-filter'),'archive filters');
  hits[0].querySelector('button[data-draw]').click();
  check(el('playback') && Number(el('step').max)===(ring?latest.length:90-latest.length),'playback length');
  change('step',ring?5:1,'input');
  check(Number(el('step').value)===(ring?5:1),'playback step');
  action('clear-query').click();
  check(!el('search').value && nodes('#archive-rows [data-draw-id]').length>1,'clear search');
  el('tab-help').click();
  check(el('content').innerText.length>250,'help');
  change('horizon',5);
  el('tab-stats').click();
  return {game:'stoloto'+prefix,count,last,tested,forecast,verified:['logos','theme','analysis','forecast','historical',
   'journal','sets','ticket cost','search','period','playback','help',ring?'finance':'paste']};
 }catch(e){return {error:String(e)};}
})()";
        return await VerifyNumberPageAsync(directory, probe, prefix);
    }

    private async Task<object> VerifyNewGamesAsync(string directory)
    {
        string prefix = game.Substring("stoloto".Length);
        string probe = @"(async () => {
 const prefix='" + prefix + @"';
 const el=id=>document.getElementById(id);
 if(el('archive-status')?.dataset.state==='error')return {error:el('warning')?.textContent||'archive error'};
 if(el('archive-status')?.dataset.state!=='ready')return null;
 try {
  const check=(v,name)=>{if(!v)throw new Error(name)};
  const nodes=selector=>[...document.querySelectorAll(selector)];
  const action=name=>document.querySelector('button[data-action='+name+']');
  const change=(id,value,type='change')=>{
   const target=el(id);
   check(target,id+' missing');
   target.value=value;
   target.dispatchEvent(new Event(type,{bubbles:true}));
  };
  const balls=id=>nodes('#'+id+' b').map(b=>Number(b.textContent));
  const digits=element=>element.textContent.replace(/\s+/g,'');
  const count=Number(el('archive-state').dataset.count),last=Number(el('archive-state').dataset.latest);
  const shoe=prefix==='shoe';
  check((shoe||prefix==='grab')&&document.body.dataset.game==='stoloto'+prefix,'game');
  check(count>=(shoe?119:3393)&&last>0&&el('latest-draw').innerText.includes(String(last)),'archive');
  const marks=nodes('header img');
  if(marks.some(img=>!img.complete))return null;
  check(marks.length===2&&marks.every(img=>img.naturalWidth>0),'logos');
  const theme=document.documentElement.dataset.theme;
  el('theme').click();
  check(theme!==document.documentElement.dataset.theme,'theme');
  el('theme').click();
  el('tab-stats').click();
  check(el('period').value==='all','default period');
  const verified=['logos','theme','analysis','forecast','historical','journal','sets','ticket cost','search','period','help'];
  let tested,forecast;
  if(shoe){
   const latest=balls('latest-digits');
   const field=(a,n)=>a.length===n&&new Set(a).size===n&&a.every(v=>Number.isInteger(v)&&v>=1&&v<=45);
   check(last>=589&&field(latest,latest.length)&&latest.length<=30,'unplayed balls');
   if(last===589)check(latest.join()==='5,20,29','draw 589 remainder');
   check(nodes('.heat .cell').length===45&&nodes('#events tbody tr').length===45,'number frequencies');
   check(el('target-move').value==='42','moves');
   change('target-move',20);
   check(digits(el('odds')).includes('22243771'),'jackpot odds');
   change('target-move',42);
   change('period','50');
   el('tab-forecast').click();
   check(el('window-size').value==='50'&&el('test-count').dataset.count==='0','short history');
   change('period','all');
   change('horizon',3);
   tested=Number(el('test-count').dataset.count);
   check(tested>=69&&(last!==589||tested===69),'history window');
   for(const method of ['rare','overdue','frequent']){
    change('method',method);
    const t=balls('prediction');
    check(field(t,15)&&t.every((v,i)=>Math.floor(v/10)===i%5),'prediction '+method);
   }
   forecast=balls('prediction');
   if(last===589)check(forecast.join()==='7,12,21,36,40,2,17,28,30,45,4,11,24,33,44','draw 590 example');
   check(nodes('#backtest tbody tr').length===3,'historical comparison');
   await verifySave();
   check(nodes('#journal button[data-record]').length>0,'journal');
   el('tab-sets').click();
   action('clear-set').click();
   check(el('pick-count').dataset.count==='0'&&nodes('[data-cell]').length===15,'clear ticket');
   action('fill-sample').click();
   check(el('pick-count').dataset.count==='15'&&field(nodes('[data-cell]').map(x=>+x.value),15),'sample ticket');
   action('clear-set').click();
   el('paste-panel').open=true;
   change('paste','1 16 23 35 40, 4 12 22 38 42, 2 14 21 36 45','input');
   action('apply').click();
   check(el('pick-count').dataset.count==='15'&&nodes('#preview b').length===15,'paste ticket');
   if(!action('save-set').disabled)action('save-set').click();
   check(nodes('#saved-sets tbody tr').length>0&&action('save-set').disabled,'saved set');
   const cost=()=>Number(el('system-summary').dataset.cost);
   change('ticket-count',1);
   change('draw-count',1);
   const unit=cost();
   check(unit>0&&(last!==589||unit===100),'ticket price');
   change('ticket-count',3);
   change('draw-count',8);
   check(cost()===24*unit,'ticket budget');
   change('ticket-count',1);
   change('draw-count',1);
   el('tab-archive').click();
   check(el('length-filter')&&el('round-filter'),'archive filters');
   change('round-filter','hit');
   if(last===589)check(el('search-count').textContent.startsWith('37 '),'full closures');
   action('clear-query').click();
   for(const [id,ends,hits] of [[589,'13·17·27',15],[587,'27·28·36',14]]){
    change('search',String(id),'input');
    const rows=nodes('#archive-rows [data-draw-id]');
    check(rows.length===1&&+rows[0].dataset.drawId===id&&digits(rows[0]).includes(ends),'search '+id);
    rows[0].querySelector('button[data-draw]').click();
    check(el('playback')&&+el('step').max===42&&digits(el('playback')).includes(hits+'из15'),'playback '+id);
    change('step',7,'input');
    check(+el('step').value===7&&digits(el('playback')).includes('Ход7из42'),'playback step');
    action('last-step').click();
    check(+el('step').value===42,'restore playback');
   }
   action('clear-query').click();
   check(!el('search').value&&nodes('#archive-rows [data-draw-id]').length>1,'clear search');
   change('horizon',5);
   verified.push('paste','playback','round boundaries','jackpot odds');
  }else{
   const series='10-100000-3_2_1_500000';
   check(el('series').options.length>=255&&el('horizon').value==='3','series count');
   if(count===3393)check(last===3852&&balls('latest-digits').join('')==='14325','chronological order');
   change('series',series);
   check(el('series').value===series&&el('tour').options.length===1,'comparable series');
   check(nodes('.heat .cell').length===10&&nodes('#events tbody tr').length===10,'digit frequencies');
   document.querySelector('.heat [data-event=digit_7]').click();
   check(el('detail').textContent.includes('Цифра 7'),'digit detail');
   change('period','10');
   el('tab-forecast').click();
   check(el('window-size').value==='10'&&el('test-count').dataset.count==='0','short series');
   change('period','all');
   tested=Number(el('test-count').dataset.count);
   check(tested>=12&&nodes('#backtest tbody tr').length===3,'historical comparison');
   for(const method of ['rare','overdue','frequent']){
    change('method',method);
    check(/^\d{5}$/.test(balls('prediction').join('')),'prediction '+method);
   }
   forecast=balls('prediction');
   if(count===3393)check(tested===12&&forecast.join('')==='33901','reference series');
   await verifySave();
   const record=document.querySelector('#journal button[data-record]');
   check(record,'journal');
   if(!nodes('#journal .series tbody tr').length)record.click();
   check(nodes('#journal .series tbody tr').length===3,'journal horizon');
   el('tab-forecast').click();
   action('forecast-set').click();
   check(el('ticket-first').value+el('ticket-second').value===forecast.join(''),'forecast to ticket');
   if(!action('save-set').disabled)action('save-set').click();
   check(nodes('#saved-sets tbody tr').length>0&&action('save-set').disabled,'saved pair');
   change('series-count',3,'input');
   check(digits(el('series-cost'))==='30₽','ticket budget');
   change('series-count',1,'input');
   el('tab-archive').click();
   change('search','3871','input');
   const found=nodes('#archive-rows tr[data-draw-id]');
   check(found.length===1&&found[0].dataset.drawId==='3871'&&digits(found[0].querySelector('.pair'))==='05515','leading zeros');
   change('search','3837','input');
   const row=document.querySelector('#archive-rows tr[data-draw-id]');
   check(row?.dataset.drawId==='3837','four-round search');
   row.querySelector('[data-expand]').click();
   check(nodes('#archive-rows .extra tbody tr').length===4,'four-round results');
   document.querySelector('#archive-rows button[data-ticket]').click();
   check(nodes('input[data-round]').length===8&&el('tour').options.length===4,'four-round ticket');
   action('example').click();
   check(el('ticket-first').value==='048'&&digits(el('ticket-result').querySelector('.hero'))==='101305₽','four-round prizes');
   change('ticket-first','','input');
   check(el('ticket-result').querySelector('.hero').textContent==='—','incomplete ticket');
   el('tab-archive').click();
   action('clear-query').click();
   check(!el('search').value&&nodes('#archive-rows tr[data-draw-id]').length>1,'clear search');
   change('series',series);
   el('tab-forecast').click();
   action('forecast-set').click();
   verified.push('leading zeros','series','multiple rounds','chronological archive');
  }
  el('tab-help').click();
  check(el('content').innerText.length>250,'help');
  el('tab-stats').click();
  return {game:'stoloto'+prefix,count,last,tested,forecast,verified};
 }catch(e){return {error:String(e)};}
})()";
        return await VerifyNumberPageAsync(directory, probe, prefix);
    }

    private async Task<object> VerifyTicketAsync(string directory)
    {
        string prefix = game.Substring("stoloto".Length);
        string probe = @"(async () => {
            const prefix='" + prefix + @"',zabava=prefix==='zabava',combo=prefix==='combo'||zabava,express=prefix==='express';
            const el=id=>document.getElementById(id);
            if(el('archive-status')?.dataset.state==='error')return {error:el('warning').textContent};
            if(el('archive-status')?.dataset.state!=='ready')return null;
            try {
                const check=(v,name)=>{if(!v)throw new Error(name)};
                const change=(id,value,type='change')=>{
                    el(id).value=value;
                    el(id).dispatchEvent(new Event(type,{bubbles:true}));
                };
                const nodes=selector=>[...document.querySelectorAll(selector)];
                const action=name=>document.querySelector('button[data-action='+name+']');
                const stored=key=>JSON.parse(localStorage.getItem('fc.stoloto.'+prefix+'.v1.'+key)||'[]');
                const count=Number(el('archive-state').dataset.count),last=Number(el('archive-state').dataset.latest);
                const [size,range,minRows,minId,price]={
                    zabava:[12,24,12689,193774,150],combo:[12,24,15000,27706,15],change:[6,36,1003,1420,30],express:[24,75,15000,73413,75]
                }[prefix];
                const field=(a,n)=>a.length===n && new Set(a).size===n && a.every(x=>Number.isInteger(x)&&x>=1&&x<=range);
                const balls=id=>nodes('#'+id+' b').map(b=>Number(b.textContent));
                check(document.body.dataset.game==='stoloto'+prefix && count>=minRows && last>=minId,'archive');
                const latest=balls('latest-digits');
                if(express)check(latest.length>=31 && latest.length<=71,'Express moves');
                check(field(latest,express?latest.length:size),'draw numbers');
                const marks=nodes('header img');
                if(marks.some(img=>!img.complete))return null;
                check(marks.length===2 && marks.every(img=>img.naturalWidth>0),'local logos');
                const theme=document.documentElement.dataset.theme;
                el('theme').click();
                check(theme!==document.documentElement.dataset.theme,'theme');
                el('theme').click();
                check(nodes('.heat .cell').length===range && nodes('#events tbody tr').length===range,'number frequencies');
                if(!express){
                    for(const [group,rows] of [['sums',combo?145:181],['odd',size+1],['numbers',range]]){
                        document.querySelector('[data-group='+group+']').click();
                        check(nodes('#events tbody tr').length===rows,'event group '+group);
                    }
                }
                check(el('period').value==='300','default period');
                change('horizon',3);
                el('tab-forecast').click();
                const tested=Number(el('test-count').dataset.count);
                check(tested===250 && el('window-size').value==='50','history window');
                for(const method of ['rare','overdue','frequent']){
                    change('method',method);
                    check(field(balls('prediction'),size),'prediction '+method);
                }
                const forecast=balls('prediction');
                if(!express){
                    if(last===minId)check(forecast.join()===(zabava?'3,4,6,7,9,10,11,12,13,19,20,21':combo?'1,3,7,9,10,11,12,14,15,17,19,21':'1,2,14,18,22,31'),'reference forecast');
                    change('test-mode','model');
                    check(nodes('#backtest tbody tr').length===3,'model comparison');
                    change('test-mode','archive');
                }
                check(nodes('#backtest tbody tr').length===3,'historical comparison');
                await verifySave();
                check(el('journal') && el('journal').innerText.trim().length>0,'journal');
                if(!express)check(stored('journal').some(row=>row.start===last+1 && row.horizon===3 &&
                    row.numbers.join()===forecast.join()),'saved forecast');
                el('tab-sets').click();
                action('clear-set').click();
                if(express){
                    check(Number(el('pick-count').dataset.count)===0,'clear Express card');
                    action('fill-sample').click();
                    check(Number(el('pick-count').dataset.count)===24,'full Express card');
                }else{
                    for(let n=0;n<size;n++)nodes('[data-pick]')[n].click();
                    check(nodes('#distribution tbody tr').length===size+1,'distribution');
                    if(combo){
                        action('complement').click();
                        const selected=nodes('[data-pick][aria-pressed=true]').map(b=>Number(b.dataset.pick));
                        check(selected.length===12 && selected.every(n=>n>12),'complement');
                        action('complement').click();
                    }
                }
                if(!action('save-set').disabled)action('save-set').click();
                check(el('saved-sets') && action('save-set').disabled,'saved set');
                if(zabava){
                    check(el('pair-summary').dataset.common==='0','opposite pair');
                    change('pair-ticket','copy');
                    check(el('pair-summary').dataset.common==='12','identical tickets');
                    change('pair-ticket','inverse');
                    change('multiplier',30);
                    check(el('system-summary').dataset.cost==='4500','Zabava multiplier');
                }else if(combo){
                    const sets=stored('sets'),log=stored('journal');
                    change('design','crazy');
                    check(document.body.dataset.design==='crazy' &&
                        document.querySelector('header .game-logo').src.endsWith('/stolotocombo-crazy-logo.png'),'second design');
                    check(el('saved-sets') && action('save-set').disabled && sets.length &&
                        JSON.stringify(stored('sets'))===JSON.stringify(sets) && JSON.stringify(stored('journal'))===JSON.stringify(log),
                        'shared sets and journal');
                    change('design','sweet');
                    check(document.body.dataset.design==='sweet','restore design');
                }
                if(combo||express)change('multiplier',1);
                change('ticket-count',2);
                change('draw-count',3);
                check(Number(el('system-summary').dataset.cost)===6*price,'cost for six tickets');
                change('ticket-count',1);
                change('draw-count',1);
                el('tab-archive').click();
                change('search',String(last),'input');
                const hits=nodes('#archive-rows [data-draw-id]');
                check(hits.length===1 && Number(hits[0].dataset.drawId)===last,'search');
                action('clear-query').click();
                check(!el('search').value && nodes('#archive-rows [data-draw-id]').length>1,'clear search');
                el('tab-help').click();
                check(el('content').innerText.length>250,'help');
                change('horizon',5);
                el('tab-stats').click();
                return {game:'stoloto'+prefix,count,last,tested,forecast,verified:['logos','theme','analysis','forecast','historical',
                    'journal','sets','ticket cost','search','period','help',...(express?['card']:['sums','odd','distribution']),
                    ...(zabava?['two tickets','complement']:combo?['design','complement']:[])]};
            }catch(e){return {error:String(e)};}
        })()";
        return await VerifyNumberPageAsync(directory, probe, prefix);
    }

    private async Task<object> VerifyKenoAsync(string directory)
    {
        const string probe = @"(async () => {
            const el=id=>document.getElementById(id);
            if(el('archive-status')?.dataset.state==='error')return {error:el('warning').textContent};
            if(el('archive-status')?.dataset.state!=='ready')return null;
            try {
                const check=(v,name)=>{if(!v)throw new Error(name)};
                const change=(id,value,type='change')=>{
                    el(id).value=value;
                    el(id).dispatchEvent(new Event(type,{bubbles:true}));
                };
                const nodes=selector=>[...document.querySelectorAll(selector)];
                const action=name=>document.querySelector('button[data-action='+name+']');
                const count=Number(el('archive-state').dataset.count),last=Number(el('archive-state').dataset.latest);
                const field=(a,n)=>a.length===n && new Set(a).size===n && a.every(x=>Number.isInteger(x)&&x>=1&&x<=80);
                const balls=id=>nodes('#'+id+' b').map(b=>Number(b.textContent));
                check(document.body.dataset.game==='stolotokeno' && count>=15000 && last>=333642,'archive');
                check(field(balls('latest-digits'),20),'twenty balls');
                const marks=nodes('header img');
                if(marks.some(img=>!img.complete))return null;
                check(marks.length===2 && marks.every(img=>img.naturalWidth>0),'local logos');
                const theme=document.documentElement.dataset.theme;
                el('theme').click();
                check(theme!==document.documentElement.dataset.theme,'theme');
                el('theme').click();
                check(nodes('.heat .cell').length===80 && nodes('#events tbody tr').length===80,'number frequencies');
                for(const [group,rows] of [['parity',3],['columns',10],['digits',10],['numbers',80]]){
                    document.querySelector('[data-group='+group+']').click();
                    check(nodes('#events tbody tr').length===rows,'event group '+group);
                }
                check(el('period').value==='300','default period');
                change('horizon',3);
                el('tab-forecast').click();
                const tested=Number(el('test-count').dataset.count);
                check(tested===250,'history window');
                for(const mode of ['parity','column','numbers']){
                    change('mode',mode);
                    check(el('mode').value===mode && nodes('#backtest tbody tr').length===3,'historical comparison '+mode);
                }
                for(const method of ['rare','overdue','frequent']){
                    change('method',method);
                    check(field(balls('prediction'),10),'prediction '+method);
                }
                const forecast=balls('prediction');
                await verifySave();
                check(el('journal') && el('journal').innerText.trim().length>0,'journal');
                el('tab-sets').click();
                action('clear-set').click();
                for(const n of [1,2,3])nodes('[data-pick]')[n-1].click();
                check(nodes('#distribution tbody tr').length===4,'three picks give four hit counts');
                if(!action('save-set').disabled)action('save-set').click();
                check(el('saved-sets') && action('save-set').disabled,'saved set');
                el('tab-archive').click();
                change('search',String(last),'input');
                const hits=nodes('#archive-rows [data-draw-id]');
                check(hits.length===1 && Number(hits[0].dataset.drawId)===last,'search');
                action('clear-query').click();
                check(!el('search').value && nodes('#archive-rows [data-draw-id]').length>1,'clear search');
                el('tab-help').click();
                check(el('content').innerText.length>250,'help');
                change('horizon',5);
                el('tab-stats').click();
                return {game:'stolotokeno',count,last,tested,forecast,verified:['logos','theme','analysis','parity','columns','digits','forecast','historical','journal','sets','distribution','search','period','help']};
            }catch(e){return {error:String(e)};}
        })()";
        return await VerifyNumberPageAsync(directory, probe, "keno");
    }

    private async Task<object> VerifyRapidoAsync(string directory)
    {
        bool pro = game == "stolotopro";
        bool ultra = game == "stolotoultra";
        bool drive = game == "stolotodrive";
        string probe = @"(async () => {
            const el = id => document.getElementById(id);
            if (el('archive-status')?.dataset.state === 'error') return {error: el('warning').textContent};
            if (el('archive-status')?.dataset.state !== 'ready') return null;
            try {
                const check = (v, name) => {if (!v) throw new Error(name)};
                const change = (id, value, type = 'change') => {
                    el(id).value=value;
                    el(id).dispatchEvent(new Event(type,{bubbles:true}));
                };
                const count=Number(el('archive-state').dataset.count);
                const last=Number(el('archive-state').dataset.latest);
                const pro=" + (pro ? "true" : "false") + @";
                const ultra=" + (ultra ? "true" : "false") + @";
                const drive=" + (drive ? "true" : "false") + @";
                const prefix=pro?'fc.stoloto.rapido.pro.v1.':ultra?'fc.stoloto.rapido.ultra.v1.':drive?'fc.stoloto.rapido.drive.v1.':'fc.stoloto.rapido.start.v1.';
                check(document.body.dataset.game===(pro?'stolotopro':ultra?'stolotoultra':drive?'stolotodrive':'stolotorapido') &&
                    count>=15000 && last>=(pro?379502:ultra?47549:drive?29003:190378),'archive');
                const nodes = selector => [...document.querySelectorAll(selector)];
                const action = name => document.querySelector('button[data-action='+name+']');
                const stored = key => JSON.parse(localStorage.getItem(prefix+key)||'[]');
                const valid = x => x.numbers.length===8 && new Set(x.numbers).size===8 &&
                    x.numbers.every(n=>Number.isInteger(n)&&n>=1&&n<=20) && [1,2,3,4].includes(x.bonus);
                const same = (a,b) => valid(a) && valid(b) && a.bonus===b.bonus && a.numbers.every(x=>b.numbers.includes(x));
                const prediction = () => ({numbers:nodes('#prediction b:not(.bonus)').map(b=>+b.textContent),
                    bonus:+document.querySelector('#prediction .bonus').textContent});
                const picked = () => ({numbers:nodes('[data-pick][aria-pressed=true]').map(b=>+b.dataset.pick),
                    bonus:+document.querySelector('[data-bonus][aria-pressed=true]').dataset.bonus});
                check(nodes('.heat .cell').length===24 && nodes('#latest-digits b').length===9,'two fields');
                document.querySelector('.heat .cell[data-event=bonus_1]').click();
                check(el('detail').textContent.includes('25%'),'bonus probability');
                const marks = [...document.querySelectorAll('header .brand img')];
                if(marks.some(img=>!img.complete))return null;
                check(marks.length===2 && marks.every(img=>img.naturalWidth>0 && img.naturalHeight>0),'local logos');
                const initialTheme=document.documentElement.dataset.theme;
                el('theme').click();
                check(initialTheme!==document.documentElement.dataset.theme &&
                    localStorage.getItem(prefix+'theme')===document.documentElement.dataset.theme,'theme');
                el('theme').click();
                check(initialTheme===document.documentElement.dataset.theme,'restore theme');
                document.querySelector('.heat .cell[data-event=number_7]').click();
                check(el('detail').textContent.includes('Число 7'),'number details');
                el('tab-forecast').click();
                const tested=Number(el('test-count').dataset.count);
                check(el('period').value==='300' && el('window-size').value==='50' && tested===250 &&
                    el('backtest').tBodies[0].rows.length===3,'backtest 300/50');
                change('horizon',3);
                const forecast=prediction();
                check(valid(forecast),'forecast');
                change('method','rare');
                check(valid(prediction()),'rare forecast');
                change('method','overdue');
                check(valid(prediction()),'forecast with pauses');
                change('method','frequent');
                check(same(forecast,prediction()),'restore forecast');
                await verifySave();
                if(!el('journal'))el('tab-log').click();
                const row=stored('journal').find(x=>x.start===last+1 && x.horizon===3 && x.window===50 &&
                    x.method==='frequent' && same(x,forecast));
                check(row && el('journal').textContent.includes(row.numbers.join(' ')),'journal');
                const record=nodes('#journal button[data-record]').find(b=>b.textContent.includes(String(last+1)) &&
                    b.textContent.includes(String(last+3)) && b.closest('tr').textContent.includes(row.numbers.join(' ')));
                check(record,'journal range');
                record.click();
                check(nodes('.series tbody tr').length===3,'journal details');
                el('tab-forecast').click();
                action('forecast-set').click();
                check(nodes('[data-pick]').length===20 && nodes('[data-bonus]').length===4 &&
                    same(forecast,picked()),'forecast to sets');
                action('clear-set').click();
                for(let i=1;i<=8;i++)nodes('[data-pick]')[i-1].click();
                check(!el('distribution') && action('save-set').disabled,'missing second field');
                document.querySelector('[data-bonus]').click();
                check(picked().bonus===1 && picked().numbers.includes(1),'independent bonus');
                check(nodes('#distribution tbody tr').length===18,'distribution');
                if(drive || ultra || pro){
                    check(el('distribution').textContent.includes(pro?'250 ₽':ultra?'780 ₽':'75 ₽'),'minimum payout');
                    check(el('system-summary').dataset.cost===(pro?'250':ultra?'390':'75'),'price per line');
                    change('system-main',9);
                    change('system-bonus',2);
                    check(el('system-summary').dataset.lines==='18' && el('system-summary').dataset.cost===(pro?'4500':ultra?'7020':'1350'),'expanded cost');
                    change('system-main',8);
                    change('system-bonus',1);
                }
                if(!action('save-set').disabled)action('save-set').click();
                check(action('save-set').disabled && stored('sets').some(x=>same(x,picked())),'saved set and duplicate guard');
                el('tab-archive').click();
                change('search',String(last),'input');
                const found=nodes('#archive-rows tr[data-draw-id]');
                check(found.length===1 && Number(found[0].dataset.drawId)===last,'search');
                nodes('#archive-rows [data-draw]')[0].click();
                check(nodes('#archive-rows .tag').length===9,'published payouts');
                if(drive || ultra || pro){
                    action('clear-query').click();
                    change('period','previous');
                    check(Number(nodes('#archive-rows [data-draw-id]')[0].dataset.drawId)===(pro?366712:ultra?34377:20951),'previous series');
                    change('period','current');
                    check(el('selection').textContent.includes(pro?'366713':ultra?'34378':'20952'),'current series');
                    if(ultra || pro){
                        change('period','300');
                        const first=nodes('#archive-rows [data-draw-id]')[0].dataset.drawId;
                        const price=nodes('[data-price-start]')[0];
                        check(price && price.dataset.priceEnd===first,'latest tariff interval');
                        price.click();
                        check(el('period').value==='ids' && el('from').value===price.dataset.priceStart &&
                            el('to').value===first,'tariff period selection');
                        change('period','latest-price');
                        check(el('ranges').hidden && el('selection').textContent.includes(first),'latest price filter');
                    }
                    change('period','300');
                }
                change('search','','input');
                change('bonus-filter',2);
                check(nodes('#archive-rows .bonus').length && nodes('#archive-rows .bonus').every(x=>x.textContent==='2'),'bonus filter');
                action('clear-query').click();
                check(!el('search').value && nodes('#archive-rows tr[data-draw-id]').length>1,'clear search');
                change('period','ids');
                change('from',last-60);
                change('to',last-1);
                el('tab-forecast').click();
                check(valid(prediction()) && !el('save-prediction') &&
                    Number(el('test-count').dataset.count)===10,'no hindsight');
                change('period','300');
                change('horizon',5);
                check(el('save-prediction') && Number(el('test-count').dataset.count)===250,'restore period');
                el('tab-help').click();
                check(el('toolbar').hidden && el('content').textContent.trim().length>200,'help');
                el('tab-stats').click();
                document.querySelector('.heat .cell[data-event=number_7]').click();
                document.activeElement?.blur();
                return {game:document.body.dataset.game,count,last,tested,forecast,verified:['logos','theme','analysis','forecast','backtest','journal','sets','independent fields','distribution','payouts','bonus filter','search','period','help']};
            } catch(e) {return {error:String(e)};}
        })()";
        return await VerifyNumberPageAsync(directory, probe, pro ? "pro" : ultra ? "ultra" : drive ? "drive" : "rapido");
    }

    private async Task<object> VerifyInstantAsync(string directory)
    {
        string prefix = game.Substring("stoloto".Length);
        string probe = @"(() => {
            const id = name => document.getElementById(name), key = '" + prefix + @"';
            if (document.body.dataset.error) return {error:document.body.dataset.error};
            if (document.body.dataset.ready !== 'yes') return null;
            try {
                const check=(v,msg)=>{if(!v)throw new Error(msg)};
                const [total,price,wins,profit,average,amount] = {
                    ice:[5000000,200,3150631,150631,120,100],
                    lemons:[1000000,60,338847,88847,36,200],
                    symbols:[1000000,50,462611,62611,30,50],
                    golf:[1000000,20,363370,63370,10,20],
                    newyear:[2000000,250,740405,240405,162.5,500],
                    sevens:[1000000,50,462611,62611,30,1000000],
                    bowling:[1000000,20,302556,102556,10,40],
                    postcard:[1000000,100,301265,51265,50,500],
                    luckday:[1000000,20,332003,32003,10,50],
                    tear:[1000000,30,370856,110856,18,50],
                    colors:[1000000,20,310591,60591,10,40],
                    pattern:[1000000,20,302556,102556,10,40],
                    fivebyten:[1000000,100,376006,26006,50,1000],
                    maynine:[1000000,50,338122,38122,30,40000],
                    gto:[1000000,100,376006,26006,50,1000],
                    goldseekers:[1000000,100,376006,26006,50,1000],
                    spacewalk:[1000000,100,376006,26006,50,1000],
                    threelemons:[1000000,30,320111,60111,18,100]
                }[key];
                const stats=id('stats').dataset;
                const current=['tear','colors','threelemons'].includes(key);
                const match=['gto','goldseekers','spacewalk','fivebyten','maynine'].includes(key);
                const date=match||key==='pattern'?'21':current?'20':'18';
                check(id('source-date').textContent.includes(date+'.12.2026') &&
                    id('help').textContent.includes(date+' декабря 2026 года'),'issue date');
                check(document.body.dataset.game==='stoloto'+key && Number(stats.total)===total &&
                    Number(stats.wins)===wins && Number(stats.profit)===profit,'release counts');
                const imgs=[...document.querySelectorAll('img')];
                if(imgs.some(i=>!i.complete))return null;
                check(imgs.length>=2 && imgs.every(i=>i.naturalWidth>0),'local images');
                const original=document.documentElement.dataset.theme;
                id('theme').click();
                check(document.documentElement.dataset.theme!==original,'theme');
                id('theme').click();
                id('tab-series').click();
                const n=id('series-count');
                n.value='10';n.dispatchEvent(new Event('input',{bubbles:true}));
                check(Number(id('series-summary').dataset.cost)===price*10 &&
                      Number(id('series-summary').dataset.expected)===average*10,'series');
                id('tab-check').click();
                if (match) {
                    const enter=(name,values)=>document.querySelectorAll('[data-'+name+']').forEach((f,i)=>{
                        if(values[i]==null)return;
                        check(!f.disabled,'active field');
                        f.value=String(values[i]);
                        f.dispatchEvent(new Event('input',{bubbles:true}));
                    });
                    const may=key==='maynine';
                    enter('own',may?[12,34,56,78]:[12,34,56,78,90]);
                    enter('play',may?[12,28,54,56,60,63,65,68]:[12,28,54,56,60,63,65,68,86,87]);
                    enter('prize',may?[15000,null,null,25000]:[500,null,null,500]);
                } else if (['newyear','lemons','bowling','luckday','tear','colors','threelemons','pattern'].includes(key))
                    document.querySelector('[data-check-amount=""'+amount+'""]').click();
                else {
                    document.querySelector('[data-check-mode=order]').click();
                    const input=key==='postcard'?[2,2,2]:
                        key==='golf'?[0,1,2,0,3,0]:
                        key==='sevens'?[3,0,1,2,3,1,0,2,3]:
                        key==='ice'?[0,1,0,2,3,4,0,5,6]:[0,0,0,1,1,0,0,1,1];
                    input.forEach(v=>document.querySelector('[data-check-symbol=""'+v+'""]').click());
                }
                check(Number(id('check-result').dataset.amount)===amount,'ticket payout');
                const before=Number(id('log').dataset.count);
                id('check-add').click();id('check-add').click();
                check(Number(id('log').dataset.count)===before+1,'journal duplicate prevention');
                if (key==='newyear'||key==='spacewalk') {
                    const block=key==='spacewalk'?[0,100,0]:[0,250,0,500];
                    const fields=[...document.querySelectorAll('[data-block-field]')];
                    check(fields.length===block.length,'block fields');
                    fields.forEach((f,i)=>{
                        f.value=String(block[i]);
                        f.dispatchEvent(new Event('change',{bubbles:true}));
                    });
                    id('block-add').click();id('block-add').click();
                    check(Number(id('log').dataset.count)===before+1+block.length,'atomic block entry');
                }
                id('tab-log').click();
                check(id('log-rows').querySelector('[data-entry]'),'journal entry');
                id('tab-stats').click();
                return {game:'stoloto'+key,total,price,wins,profit,average,amount,
                    verified:['images','theme','cost','expected payout','ticket','journal','duplicate']};
            } catch(e) { return {error:String(e)}; }
        })()";
        return await VerifyNumberPageAsync(directory, probe, prefix, new[] { "check", "series", "log", "help", "stats" });
    }

    private async Task<object> VerifyNumberPageAsync(string directory, string probe, string prefix, string[] captureTabs = null)
    {
        if (IsStoloto(game) && !IsOffline(game)) probe = ForecastVerification(probe);
        var deadline = DateTime.UtcNow.AddSeconds(35);
        while (DateTime.UtcNow < deadline)
        {
            string value = await WebViewConfiguration.WithTimeout(view.CoreWebView2.ExecuteScriptAsync(probe),
                TimeSpan.FromSeconds(10), lifetime.Token);
            if (value != "null")
            {
                var info = WebViewConfiguration.CreateSerializer().Deserialize<Dictionary<string, object>>(value);
                if (info.ContainsKey("error")) throw new InvalidDataException(GameTitle(game) + ": " + info["error"]);
                if (directory != null)
                {
                    foreach (string tab in captureTabs ?? ((prefix == "ultra" || prefix == "pro" || prefix == "six" || prefix == "four" || prefix == "mini" || prefix == "seven" ||
                        prefix == "sixplus" || prefix == "fiveplus" || prefix == "bigsport" ||
                        prefix == "hunt" || prefix == "challenge" || prefix == "keno" ||
                        prefix == "shoe" || prefix == "grab" || prefix == "zabava" ||
                        prefix == "russian" || prefix == "home" || prefix == "ring" ||
                        prefix == "driver" || prefix == "maniafour" || prefix == "maniafive" ||
                        prefix == "combo" || prefix == "change" || prefix == "express" ||
                        prefix == "moment" || prefix == "alfa" || prefix == "lite") ? new[] { "forecast", "sets", "archive", "stats" } : new[] { "forecast", "sets", "stats" }))
                    {
                        await view.CoreWebView2.ExecuteScriptAsync("document.getElementById('tab-" + tab + "').click()");
                        await CaptureTop3Async(directory, prefix + "-" + tab);
                    }
                    if (prefix == "challenge" || prefix == "combo")
                    {
                        const string setDesign = "const el=document.getElementById('design');el.value=";
                        const string notify = ";el.dispatchEvent(new Event('change',{bubbles:true}));";
                        string alternate = prefix == "combo" ? "crazy" : "simple";
                        string originalDesign = prefix == "combo" ? "sweet" : "challenge";
                        await view.CoreWebView2.ExecuteScriptAsync("(()=>{" + setDesign + "'" + alternate + "'" + notify + "})()");
                        await CaptureTop3Async(directory, prefix + "-" + alternate);
                        await view.CoreWebView2.ExecuteScriptAsync("(()=>{" + setDesign + "'" + originalDesign + "'" + notify + "})()");
                    }
                    await view.CoreWebView2.ExecuteScriptAsync("document.getElementById('theme').click()");
                    await CaptureTop3Async(directory, prefix + "-alternate");
                    await view.CoreWebView2.ExecuteScriptAsync("document.getElementById('theme').click()");
                    Size original = Size;
                    try
                    {
                        Width = MinimumSize.Width;
                        await CaptureTop3Async(directory, prefix + "-compact");
                        const string narrow = @"(() => {
                            for (const tab of document.querySelectorAll('nav [data-tab]')) {
                                tab.click();
                                const graph=document.querySelector('.heat');
                                if (graph && graph.scrollWidth>graph.parentElement.clientWidth+1) return 'heat';
                                if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)
                                    return tab.dataset.tab;
                            }
                            (document.getElementById('tab-stats') || document.getElementById('tab-analysis')).click();
                            return true;
                        })()";
                        string fit = await view.CoreWebView2.ExecuteScriptAsync(narrow);
                        if (fit != "true") throw new InvalidDataException(GameTitle(game) + ", ширина окна: " + fit);
                    }
                    finally { Size = original; }
                }
                return info;
            }
            await Task.Delay(150, lifetime.Token);
        }
        throw new TimeoutException("В окне «" + GameTitle(game) + "» нет тиражей.");
    }

    internal async Task<object> VerifyAsync(string directory = null)
    {
        if (IsBonus(game))
        {
            const string check = @"(() => {
                const $=id=>document.getElementById(id);
                if (!document.body.dataset.ready) return null;
                const game=new URLSearchParams(location.search).get('game');
                const logo=document.querySelector('.game-logo');
                if (!logo.complete) return null;
                if (document.body.dataset.game!==game || !logo.naturalWidth ||
                    !logo.src.endsWith('/'+game+'-logo.png') || !$('workspace').childElementCount)
                    return {error:'Не загружены значок или рабочее поле'};
                for (const key of ['journal','help','analysis']) {
                    $('tab-'+key).click();
                    if ($('tab-'+key).getAttribute('aria-current')!=='page')
                        return {error:key};
                }
                if (!$('entry-cost') || !$('entry-reward') || !$('operator-link')) return {error:'Поля журнала'};
                return {game,verified:['logo','analysis','journal','help','theme']};
            })()";
            return await VerifyNumberPageAsync(directory, check, game, new[] { "journal", "help", "analysis" });
        }
        if (IsInstant(game)) return await VerifyInstantAsync(directory);
        if (game == "stoloto3") return await VerifyTop3Async(directory);
        if (game == "stolotoall") return await VerifyAllAsync(directory);
        if (game == "stolotorapido" || game == "stolotodrive" || game == "stolotoultra" || game == "stolotopro") return await VerifyRapidoAsync(directory);
        if (game == "stolotosix") return await VerifySixAsync(directory);
        if (game == "stolotoshoe" || game == "stolotograb") return await VerifyNewGamesAsync(directory);
        if (game == "stolotorussian" || ArchiveKey(game) == "stolotohome" || game == "stolotoring")
            return await VerifyBingoArchiveAsync(directory);
        if (game == "stolotomoment" || ArchiveKey(game) == "stolotoalfa" || ArchiveKey(game) == "stolotolite")
            return await VerifyShortHistoryAsync(directory);
        if (game == "stolotozabava" || game == "stolotocombo" || game == "stolotochange" || game == "stolotoexpress")
            return await VerifyTicketAsync(directory);
        if (game == "stolotokeno") return await VerifyKenoAsync(directory);
        if (game == "stolotohunt" || game == "stolotochallenge" ||
            game == "stolotofour" || game == "stolotomini" || game == "stolotoseven" ||
            game == "stolotosixplus" || game == "stolotofiveplus" || game == "stolotobigsport")
            return await VerifySportAsync(directory);
        if (IsEight(game)) return await VerifyEightAsync();
        var core = view.CoreWebView2;
        var archiveDeadline = DateTime.UtcNow.AddSeconds(35);
        for (;;)
        {
            var loaded = await WebViewConfiguration.WithTimeout(core.ExecuteScriptAsync(
                "Boolean(document.querySelector('#panel [data-do=show-draw]'))"), TimeSpan.FromSeconds(10), lifetime.Token);
            if (loaded == "true") break;
            if (DateTime.UtcNow >= archiveDeadline) throw new TimeoutException("Интерфейс не загрузил тиражи через локальный архив.");
            await Task.Delay(150, lifetime.Token);
        }
        string probe = @"window.__fortuneLotteryVerification = null;
Promise.all([import('/math.mjs'), fetch('/api/archive?game=' + document.body.dataset.game).then(r => r.json())])
.then(async ([math, archive]) => {
    const game = document.body.dataset.game;
    const fields = game === 'top'
        ? [Array.from({ length: 12 }, (_, i) => i + 1)]
        : [[11, 12, 21, 24], [6, 7], [1]];
    const coverage = math.coverage(game, [fields]);
    const sample = archive.rows.find(row => row.verified && row.id === (game === 'top' ? 54239 : 20870));
    const samplePayout = sample ? math.evaluate(game, fields, sample).payout : null;
    if (sample && samplePayout !== (game === 'top' ? 100 : 600)) throw new Error('Выплата по контрольному тиражу расходится с архивом.');
    const required = selector => {
        const element = document.querySelector(selector);
        if (!element) throw new Error('Не найден элемент проверки: ' + selector);
        return element;
    };
    const until = async (test, message) => {
        for (let attempt = 0; attempt < 160; attempt++) {
            if (test()) return;
            await new Promise(resolve => setTimeout(resolve, 50));
        }
        throw new Error(message);
    };
    required('#sections a[href=""#help""]').click();
    await until(() => document.querySelector('#sections a[href=""#help""][aria-current=""page""]') &&
        required('#panel').innerText.trim().length > 150, 'Общая справка не отобразилась.');
    required('#sections a[href=""#generator""]').click();
    await until(() => document.querySelector('#generator-form'), 'Генератор не открылся.');
    required('button[data-help=""generator""]').click();
    const dialog = required('#help-dialog');
    await until(() => dialog.open && /генератор/i.test(required('#help-dialog-title').textContent),
        'Подробная справка генератора не отобразилась.');
    dialog.close();
    const setInput = (selector, value) => {
        const input = required(selector);
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
    };
    setInput('#generator-form input[name=""include-0""]', '1, 3');
    setInput('#generator-form input[name=""limit""]', '3');
    required('#generator-form button[type=""submit""]').click();
    await until(() => document.querySelector('#generator-results') && document.querySelector('[data-do=""save-generated""]'),
        'Генератор не показал варианты для сохранения.');
    const ticketsKey = 'lottery-calculators/v1/' + game + '/tickets';
    const priorStorage = localStorage.getItem(ticketsKey);
    let generatedSaved;
    try {
        required('[data-do=""save-generated""]').click();
        const previous = JSON.parse(priorStorage || '[]');
        const saved = JSON.parse(localStorage.getItem(ticketsKey) || '[]');
        const previousIds = new Set(previous.map(ticket => ticket.id));
        const added = saved.filter(ticket => !previousIds.has(ticket.id));
        if (!added.length || added.some(ticket => ![1, 3].every(number => ticket.fields[0].includes(number))))
            throw new Error('Сохранённые линии не соответствуют условиям генератора.');
        generatedSaved = added.length;
    } finally {
        if (priorStorage === null) localStorage.removeItem(ticketsKey);
        else localStorage.setItem(ticketsKey, priorStorage);
    }
    required('#sections a[href=""#archive""]').click();
    await until(() => document.querySelector('#panel [data-do=show-draw]'), 'Архив не открылся после проверки генератора.');
    window.__fortuneLotteryVerification = { game, count: archive.rows.length, last: archive.rows.at(-1)?.id,
        probability: coverage.probability, warningCount: archive.warnings.length, samplePayout,
        overviewHelp: true, generatorHelp: true, generatedSaved };
}).catch(error => { window.__fortuneLotteryVerification = { error: error.message }; });";
        await WebViewConfiguration.WithTimeout(core.ExecuteScriptAsync(probe), TimeSpan.FromSeconds(20), lifetime.Token);
        var deadline = DateTime.UtcNow.AddSeconds(35);
        while (DateTime.UtcNow < deadline)
        {
            var value = await WebViewConfiguration.WithTimeout(core.ExecuteScriptAsync(
                "window.__fortuneLotteryVerification && (window.__fortuneLotteryVerification.error || document.querySelector('#panel table')) ? window.__fortuneLotteryVerification : null"),
                TimeSpan.FromSeconds(10), lifetime.Token);
            if (value != "null")
            {
                var results = WebViewConfiguration.CreateSerializer().Deserialize<Dictionary<string, object>>(value);
                if (results.ContainsKey("error")) throw new IOException(Convert.ToString(results["error"]));
                if (!results.ContainsKey("count") || Convert.ToInt32(results["count"]) < 1 ||
                    Convert.ToString(results["game"]) != game ||
                    Math.Abs(Convert.ToDouble(results["probability"]) - (game == "top" ? 0.22034675514 : 0.11490683230)) > 0.0000001)
                    throw new InvalidDataException("Интерфейс и расчёт встроенного калькулятора не подтверждены.");
                return results;
            }
            await Task.Delay(150, lifetime.Token);
        }
        throw new TimeoutException("Встроенный калькулятор не отобразил архив.");
    }

    protected override void OnFormClosing(FormClosingEventArgs args)
    {
        lifetime.Cancel();
        base.OnFormClosing(args);
    }
}
