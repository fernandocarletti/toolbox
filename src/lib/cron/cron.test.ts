import { describe as group, expect, it } from "vitest";
import { CronError, cronFields, describe, kubernetesDiffers, nextRuns, parseCron, parseField, parseSystemd, segments, toCron, toSystemd } from "./cron";

const iso = (ms: number, tz = "UTC") =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(ms);
const code = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return (e as CronError).code;
  }
  return null;
};

group("campos do cron", () => {
  it("listas, intervalos, passos e nomes", () => {
    expect(parseField("*/15", "minute")).toEqual([0, 15, 30, 45]);
    expect(parseField("1-5", "dow")).toEqual([1, 2, 3, 4, 5]);
    expect(parseField("mon,wed,FRI", "dow")).toEqual([1, 3, 5]);
    expect(parseField("jan-mar", "month")).toEqual([1, 2, 3]);
    expect(parseField("10-20/5", "minute")).toEqual([10, 15, 20]);
    expect(parseField("5/20", "minute")).toEqual([5, 25, 45]); // de 5 até o fim, de 20 em 20
  });
  it("0 e 7 são domingo; 5-7 = sexta a domingo", () => {
    expect(parseField("7", "dow")).toEqual([0]);
    expect(parseField("5-7", "dow")).toEqual([0, 5, 6]);
  });
  it("erros", () => {
    expect(code(() => parseCron(""))).toBe("empty");
    expect(code(() => parseCron("* * *"))).toBe("fields");
    expect(code(() => parseCron("0 * * * * *"))).toBe("seconds");
    expect(code(() => parseCron("60 * * * *"))).toBe("range");
    expect(code(() => parseCron("x * * * *"))).toBe("value");
    expect(code(() => parseCron("*/0 * * * *"))).toBe("step");
    expect(code(() => parseCron("@reboot"))).toBe("reboot");
    expect(code(() => parseCron("@sometimes"))).toBe("macro");
  });
  it("atalhos", () => {
    expect(toCron(parseCron("@daily"))).toBe("0 0 * * *");
    expect(toCron(parseCron("@weekly"))).toBe("0 0 * * 0");
    expect(toCron(parseCron("@hourly"))).toBe("0 * * * *");
  });
  it("volta ao texto compacto", () => {
    expect(toCron(parseCron("0,15,30,45 9-17 * * mon-fri"))).toBe("*/15 9-17 * * 1-5");
    expect(toCron(parseCron("0 9 1,15 * *"))).toBe("0 9 1,15 * *");
  });
});

group("próximas execuções", () => {
  const from = Date.UTC(2026, 11, 5, 12, 0); // sáb 05/12/2026 12:00 UTC
  it("dias úteis às 9h em São Paulo", () => {
    const runs = nextRuns(parseCron("0 9 * * 1-5"), from, "America/Sao_Paulo", 3).map((ms) => iso(ms, "America/Sao_Paulo"));
    expect(runs).toEqual(["2026-12-07 09:00", "2026-12-08 09:00", "2026-12-09 09:00"]);
  });
  it("cron: dia do mês OU dia da semana quando os dois são restritos", () => {
    const runs = nextRuns(parseCron("0 0 13 * 5"), from, "UTC", 4).map((ms) => iso(ms));
    // sextas e dias 13
    expect(runs).toEqual(["2026-12-11 00:00", "2026-12-13 00:00", "2026-12-18 00:00", "2026-12-25 00:00"]);
  });
  it("cron: campo de dia que começa com * não liga o OU (cronie, Kubernetes)", () => {
    // dias ímpares que caem na segunda, como o crontab.guru mostra
    const s = parseCron("0 0 */2 * 1");
    expect(nextRuns(s, from, "UTC", 2).map((ms) => iso(ms))).toEqual(["2026-12-07 00:00", "2026-12-21 00:00"]);
    expect(toCron(s)).toBe("0 0 */2 * 1");
    expect(toSystemd(s)).toEqual(["Mon *-*-01/2 00:00:00"]);
    expect(describe(s)).toMatchObject({ dayRule: "and", dow: [1] });
    // o mesmo do outro lado: dia 13, se cair em dia de semana par
    expect(nextRuns(parseCron("0 0 13 * */2"), from, "UTC", 1).map((ms) => iso(ms))).toEqual(["2026-12-13 00:00"]);
  });
  it("toCron mantém a regra do dia (OU/E) do original", () => {
    for (const e of ["0 0 1-31/2 * 1", "0 0 */2 * 1", "0 0 1-7 * 0-6/2", "0 0 */10,15 * 3", "0 0 13 * 5", "0 0 13 * */2", "0 0 1-31 * 1", "0 0 5 * 0-6"]) {
      const s = parseCron(e);
      const again = parseCron(toCron(s)!);
      expect(again.dayRule, e).toBe(s.dayRule);
      expect(nextRuns(again, from, "UTC", 20), e).toEqual(nextRuns(s, from, "UTC", 20));
    }
    expect(toCron(parseCron("0 0 1-31/2 * 1"))).toBe("0 0 1-31/2 * 1");
    // primeira segunda do mês: "*/31" (só o dia 1) liga o E sem mudar os dias
    const first = parseSystemd("Mon *-*-01..07 00:00");
    expect(nextRuns(parseCron(toCron(first)!), from, "UTC", 5)).toEqual(nextRuns(first, from, "UTC", 5));
    expect(toCron(parseSystemd("Mon *-*-08..14 00:00"))).toBeNull(); // segunda segunda-feira: o cron não diz
    expect(cronFields(parseSystemd("Mon *-*-08..14 00:00"))).toEqual(["0", "0", "8-14", "*", "1"]);
  });
  it("Kubernetes: um passo no campo de dia vira OU", () => {
    expect(kubernetesDiffers(parseCron("0 0 */2 * 1"))).toBe(true);
    for (const e of ["0 0 * * 1", "0 0 13 * 5", "0 0 */2 * *"]) expect(kubernetesDiffers(parseCron(e))).toBe(false);
  });
  it("cron: ? vale como * nos campos de dia", () => {
    const runs = (e: string) => nextRuns(parseCron(e), from, "UTC", 5);
    expect(runs("0 0 ? * 1")).toEqual(runs("0 0 * * 1"));
    expect(runs("0 0 15 * ?")).toEqual(runs("0 0 15 * *"));
    expect(toCron(parseCron("0 0 ? * 1"))).toBe("0 0 * * 1");
    expect(code(() => parseCron("? 0 * * *"))).toBe("value");
  });
  it("systemd: E (só sexta-feira 13)", () => {
    const runs = nextRuns(parseSystemd("Fri *-*-13 00:00"), from, "UTC", 2).map((ms) => iso(ms));
    expect(runs).toEqual(["2027-08-13 00:00", "2028-10-13 00:00"]);
  });
  it("29 de fevereiro", () => {
    expect(nextRuns(parseCron("0 0 29 2 *"), from, "UTC", 1).map((ms) => iso(ms))).toEqual(["2028-02-29 00:00"]);
  });
  it("horário de verão: hora pulada não roda, hora repetida roda uma vez", () => {
    // Nova York: 08/03/2026 02:00 não existe; 01/11/2026 01:00 acontece duas vezes
    const ny = "America/New_York";
    const skip = nextRuns(parseCron("30 2 * * *"), Date.UTC(2026, 2, 7, 12), ny, 2).map((ms) => iso(ms, ny));
    expect(skip).toEqual(["2026-03-09 02:30", "2026-03-10 02:30"]);
    const rep = nextRuns(parseCron("30 1 * * *"), Date.UTC(2026, 9, 31, 12), ny, 2);
    expect(rep[1] - rep[0]).toBe(25 * 3600_000); // 01:30 do dia 1 só uma vez, depois 01:30 do dia 2
  });
});

group("systemd", () => {
  it("atalhos e formato completo", () => {
    expect(toCron(parseSystemd("daily"))).toBe("0 0 * * *");
    expect(toCron(parseSystemd("Mon..Fri *-*-* 09:00:00"))).toBe("0 9 * * 1-5");
    expect(toCron(parseSystemd("*-*-* *:00/15"))).toBe("*/15 * * * *");
    expect(toCron(parseSystemd("Sat,Sun 10:30"))).toBe("30 10 * * 0,6");
    expect(parseSystemd("Mon..Fri 09:00 America/Sao_Paulo").tz).toBe("America/Sao_Paulo");
    expect(parseSystemd("daily UTC").tz).toBe("UTC");
  });
  it("o que não cabe no cron", () => {
    expect(code(() => parseSystemd("*-*-* 09:00:30"))).toBe("seconds");
    expect(code(() => parseSystemd("2027-*-* 09:00"))).toBe("year");
    expect(code(() => parseSystemd("*-*~01 09:00"))).toBe("unsupported");
  });
  it("cron → systemd", () => {
    expect(toSystemd(parseCron("0 9 * * 1-5"))).toEqual(["Mon..Fri *-*-* 09:00:00"]);
    expect(toSystemd(parseCron("*/15 * * * *"))).toEqual(["*-*-* *:00/15:00"]);
    expect(toSystemd(parseCron("0 0 1 */3 *"))).toEqual(["*-01/3-01 00:00:00"]);
    // OU do cron vira duas linhas no systemd
    expect(toSystemd(parseCron("0 0 13 * 5"))).toEqual(["*-*-13 00:00:00", "Fri *-*-* 00:00:00"]);
  });
  it("ida e volta mantém as execuções", () => {
    const from = Date.UTC(2026, 0, 1);
    for (const e of ["0 9 * * 1-5", "*/15 8-18 * * *", "0 0 1 */3 *", "30 6 * jan,jul mon"]) {
      const s = parseCron(e);
      const back = parseSystemd(toSystemd(s)[0]);
      expect(nextRuns(back, from, "UTC", 20), e).toEqual(nextRuns(s, from, "UTC", 20));
    }
  });
});

group("descrição", () => {
  it("descrição estruturada", () => {
    expect(describe(parseCron("0 9 * * 1-5"))).toMatchObject({ times: { kind: "list", times: [[9, 0]] }, dow: [1, 2, 3, 4, 5], dom: null, month: null });
    expect(describe(parseCron("*/15 * * * *")).times).toEqual({ kind: "minuteStep", step: 15, hours: null });
    expect(describe(parseCron("* * * * *")).times).toEqual({ kind: "everyMinute", hours: null });
    expect(describe(parseCron("5 * * * *")).times).toEqual({ kind: "minutesPast", minutes: [5], hours: null });
  });
});

group("trechos por campo (destaque)", () => {
  const fields = (t: string, d: "cron" | "systemd") => segments(t, d).filter((x) => x.field).map((x) => `${x.text}=${x.field}`);
  it("cron: as cinco palavras", () => {
    expect(fields("0 9 * * 1-5", "cron")).toEqual(["0=minute", "9=hour", "*=dom", "*=month", "1-5=dow"]);
    expect(fields("@daily", "cron")).toEqual([]);
  });
  it("systemd: dia da semana, mês, dia, hora e minuto", () => {
    expect(fields("Mon..Fri *-*-* 09:00:00 UTC", "systemd")).toEqual(["Mon..Fri=dow", "*=month", "*=dom", "09=hour", "00=minute"]);
    expect(fields("*-01,07-01 10:30", "systemd")).toEqual(["01,07=month", "01=dom", "10=hour", "30=minute"]);
    expect(fields("daily", "systemd")).toEqual([]);
  });
  it("cobre o texto inteiro", () => {
    const t = "Sat,Sun  *-*-15 10:30:00 Europe/Lisbon";
    expect(segments(t, "systemd").map((x) => x.text).join("")).toBe(t);
  });
});
