#!/usr/bin/env node
import { Command } from 'commander';
import { ApiClient, ApiError } from './api';
import { loadConfig } from './config';
import { ok, fail, emit, ExitCode, logStderr } from './envelope';
import { getNetWorth, searchTransactions } from './tools/registry';
import { money, signed, pct } from './format';
import { runAsk } from './ask';

function makeApi(): ApiClient {
  const cfg = loadConfig();
  return new ApiClient(cfg.baseUrl, cfg.token);
}

/** Run an async handler, map errors to envelopes + exit codes, never throw. */
async function run(json: boolean, fn: () => Promise<number>): Promise<void> {
  try {
    process.exitCode = await fn();
  } catch (e) {
    const isApi = e instanceof ApiError;
    emit(fail((e as Error).message), json, () => '');
    process.exitCode = isApi ? ExitCode.API : ExitCode.ERROR;
  }
}

const program = new Command();
program
  .name('fin')
  .description('AI-native CLI for Findarwin personal finance')
  .version('0.1.0');

program
  .command('health')
  .description('Check the Findarwin API is reachable')
  .option('--json', 'output a machine-readable JSON envelope', false)
  .action(async (opts) => {
    await run(opts.json, async () => {
      const data = await makeApi().get<{ status: string }>('/health');
      return emit(ok(data), opts.json, (d) => `API healthy (${d.status})`);
    });
  });

program
  .command('networth')
  .description('Show current net worth and recent change')
  .option('--json', 'output a machine-readable JSON envelope', false)
  .action(async (opts) => {
    await run(opts.json, async () => {
      const data = await getNetWorth.run(makeApi(), {});
      return emit(ok(data, { source: 'get_networth' }), opts.json, (d) => {
        const lines = [`Net worth: ${money(d.netWorth)}`];
        lines.push(`  Synced accounts: ${money(d.syncedBalance)}`);
        if (d.manualAssets) lines.push(`  Manual assets:   ${money(d.manualAssets)}`);
        if (d.manualLiabilities) lines.push(`  Manual debts:   -${money(d.manualLiabilities)}`);
        if (d.dayOverDay)
          lines.push(`  Day (synced):  ${signed(d.dayOverDay.changeAmount)} (${pct(d.dayOverDay.changePercent)})`);
        if (d.weekOverWeek)
          lines.push(`  Week (synced): ${signed(d.weekOverWeek.changeAmount)} (${pct(d.weekOverWeek.changePercent)})`);
        if (d.oldestValuationAsOf)
          lines.push(`  (oldest manual value as of ${d.oldestValuationAsOf.slice(0, 10)})`);
        return lines.join('\n');
      });
    });
  });

const tx = program.command('tx').description('Transactions');
tx.command('search')
  .description('Search transactions by date/account/category/description')
  .option('--from <date>', 'inclusive start date YYYY-MM-DD')
  .option('--to <date>', 'inclusive end date YYYY-MM-DD')
  .option('--account <id>', 'account id')
  .option('--category <name>', 'AI category, e.g. Groceries')
  .option('--query <text>', 'description substring')
  .option('--limit <n>', 'max rows', (v) => parseInt(v, 10))
  .option('--json', 'output a machine-readable JSON envelope', false)
  .action(async (opts) => {
    // Validate CLI inputs through the same Zod schema the tool uses; bad
    // --limit/dates become a stable USAGE error instead of garbage output.
    const parsed = searchTransactions.input.safeParse({
      from: opts.from,
      to: opts.to,
      accountId: opts.account,
      category: opts.category,
      query: opts.query,
      limit: opts.limit,
    });
    if (!parsed.success) {
      const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      emit(fail(`Invalid arguments: ${msg}`), opts.json, () => '');
      process.exitCode = ExitCode.USAGE;
      return;
    }
    await run(opts.json, async () => {
      const data = await searchTransactions.run(makeApi(), parsed.data);
      return emit(ok(data, { source: 'search_transactions' }), opts.json, (d) => {
        const head = `${d.count} transactions | income ${money(d.totalIncome)} | expenses ${money(
          d.totalExpenses
        )} | net ${money(d.net)}`;
        const rows = d.transactions
          .slice(0, 20)
          .map(
            (t) =>
              `  ${String(t.postedAt).slice(0, 10)}  ${money(t.amount).padStart(12)}  ${
                t.category ?? '-'
              }  ${t.description}`
          );
        const lines = [head, ...rows];
        if (d.count > d.transactions.length) {
          lines.push(`  (showing ${d.transactions.length} of ${d.count}; totals cover all ${d.count})`);
        }
        return lines.join('\n');
      });
    });
  });

program
  .command('mcp')
  .description('Run an MCP server (stdio) exposing the finance tools to agents')
  .action(async () => {
    const { startMcpServer } = await import('./mcp');
    await startMcpServer();
  });

program
  .command('ask')
  .argument('<question>', 'natural-language question about your finances')
  .description('Answer a question by calling typed finance tools (AI-native)')
  .option('--json', 'output a machine-readable JSON envelope', false)
  .action(async (question, opts) => {
    await run(opts.json, async () => {
      const result = await runAsk(question, makeApi());
      return emit(ok(result, { source: 'ask' }), opts.json, (r) => {
        const lines = [r.answer, ''];
        lines.push('Tools used:');
        for (const c of r.toolCalls) {
          const prov = c.resultKind === 'rows' ? `${c.rowCount} rows` : 'ok';
          lines.push(`  - ${c.tool}(${JSON.stringify(c.input)}) → ${prov}`);
        }
        if (r.caveats.length) {
          lines.push('Caveats:');
          for (const c of r.caveats) lines.push(`  - ${c}`);
        }
        return lines.join('\n');
      });
    });
  });

// Route Commander's own exits (usage errors, --help, --version) through stable
// exit codes instead of letting them bypass our discipline.
program.exitOverride();

program.parseAsync(process.argv).catch((e) => {
  const code = (e as { code?: string }).code;
  if (code === 'commander.helpDisplayed' || code === 'commander.version' || code === 'commander.help') {
    process.exitCode = ExitCode.OK;
  } else if (typeof code === 'string' && code.startsWith('commander.')) {
    process.exitCode = ExitCode.USAGE;
  } else {
    logStderr(`Fatal: ${(e as Error).message}`);
    process.exitCode = ExitCode.ERROR;
  }
});
