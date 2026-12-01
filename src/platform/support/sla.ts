import "server-only";

import { z } from "zod";

import { log, newId } from "@/lib";
import { recordPlatformEvent } from "@/platform/audit";
import {
  assertStaffPermission,
  confirmStaffAction,
  requestTrace,
  staffMay,
} from "@/platform/staff";
import { LOCKING_TRANSACTION, db, forOrganization } from "@/server";

import {
  NoBusinessTimeError,
  addBusinessMinutes,
  formatLocalDate,
  guaranteedBusinessMinutes,
  isValidTimeZone,
  localDateOf,
  nextLocalDate,
  parseLocalDate,
  zonedDateTimeToUtc,
  type BusinessCalendar,
  type LocalDate,
} from "./business-time";
import { oneLine } from "./shared";
import {
  SLA_CLOCK_STATE_LABELS,
  ticketSla,
  type SlaClockState,
  type SlaTemplateRules,
  type TicketSla,
} from "./sla-rules";
import {
  SUPPORT_TICKET_PRIORITIES,
  type SupportTicketPriority,
  type SupportTicketStatus,
} from "./states";
import { namesOf } from "./tickets";

export const SLA_SCAN_MAX = 2000;
export const SLA_TEMPLATES_MAX = 100;
export const SLA_MINUTES_MAX = 100_000;
export const SLA_HOLIDAYS_MAX = 60;
export const CONTRACT_HOURS_MAX = 1000;
export const CONTRACT_NOTES_MAX = 500;
export const CONTRACTS_PER_COMPANY_MAX = 200;
export const PROVISIONAL_NOTICE = "Provisional, no contractual";

const NO_PERMISSION = "No tienes permiso para administrar SLA.";
const WEEKDAY_LABELS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];

export type SlaMinutesField =
  `${Lowercase<SupportTicketPriority>}${"First" | "Resolution"}`;

export type SlaTemplateField =
  | "name"
  | SlaMinutesField
  | "workDays"
  | "startTime"
  | "endTime"
  | "timeZone"
  | "holidays";

export type SlaTemplateInput = {
  name: unknown;
  minutes: Partial<Record<SlaMinutesField, unknown>>;
  workDays: unknown;
  startTime: unknown;
  endTime: unknown;
  timeZone: unknown;
  holidays: unknown;
  contractual: unknown;
  makeDefault: unknown;
};

export type SlaFailure = {
  ok: false;
  formError?: string;
  fieldErrors?: Partial<Record<string, string>>;
};

export type SlaTemplateResult = { ok: true; templateId: string } | SlaFailure;

export type StaffConfirmation = { password: string; code: string };

export type StepUpFailure = {
  ok: false;
  stepUpError: string;
  stepUpField?: "password" | "code";
};

class SlaRejected extends Error {
  constructor(readonly result: SlaFailure) {
    super("sla rejected");
  }
}

function reject(
  formError: string | undefined,
  fieldErrors?: Partial<Record<string, string>>,
): never {
  throw new SlaRejected({ ok: false, formError, fieldErrors });
}

type ParsedTemplate = {
  name: string;
  minutes: Record<SlaMinutesField, number>;
  workDays: string;
  startMinute: number;
  endMinute: number;
  timeZone: string;
  holidays: string[];
  contractual: boolean;
  makeDefault: boolean;
};

function parseClock(value: unknown, allowMidnightEnd: boolean): number | null {
  const text = String(value ?? "").trim();
  const match = /^(\d{1,2}):(\d{2})$/.exec(text);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (minutes > 59) return null;
  if (hours === 24 && minutes === 0 && allowMidnightEnd) return 1440;
  if (hours > 23) return null;
  return hours * 60 + minutes;
}

export function formatClock(minuteOfDay: number): string {
  return `${String(Math.floor(minuteOfDay / 60)).padStart(2, "0")}:${String(minuteOfDay % 60).padStart(2, "0")}`;
}

const nameSchema = z
  .string()
  .transform(oneLine)
  .pipe(
    z
      .string()
      .min(3, "Escribe un nombre de al menos 3 caracteres.")
      .max(80, "El nombre puede tener hasta 80 caracteres."),
  );

export function parseTemplateInput(
  input: SlaTemplateInput,
): { ok: true; data: ParsedTemplate } | SlaFailure {
  const fieldErrors: Partial<Record<SlaTemplateField, string>> = {};
  const name = nameSchema.safeParse(String(input.name ?? ""));
  if (!name.success) fieldErrors.name = name.error.issues[0]!.message;
  const minutes = {} as Record<SlaMinutesField, number>;
  for (const priority of SUPPORT_TICKET_PRIORITIES) {
    const key = priority.toLowerCase() as Lowercase<SupportTicketPriority>;
    for (const kind of ["First", "Resolution"] as const) {
      const field = `${key}${kind}` as SlaMinutesField;
      const raw = String(input.minutes?.[field] ?? "").trim();
      const value = /^\d{1,6}$/.test(raw) ? Number(raw) : NaN;
      if (!Number.isInteger(value) || value < 1 || value > SLA_MINUTES_MAX) {
        fieldErrors[field] = "Escribe minutos hábiles enteros, de 1 a 100,000.";
      } else {
        minutes[field] = value;
      }
    }
    const first = minutes[`${key}First` as SlaMinutesField];
    const resolution = minutes[`${key}Resolution` as SlaMinutesField];
    if (first && resolution && resolution < first) {
      fieldErrors[`${key}Resolution` as SlaMinutesField] =
        "La resolución no puede ser menor que la primera respuesta.";
    }
  }
  const days = (Array.isArray(input.workDays) ? input.workDays : [])
    .map((day) => String(day))
    .filter((day) => /^[1-7]$/.test(day));
  const workDays = [...new Set(days)].sort().join("");
  if (workDays === "") fieldErrors.workDays = "Elige al menos un día hábil.";
  const startMinute = parseClock(input.startTime, false);
  const endMinute = parseClock(input.endTime, true);
  if (startMinute === null) {
    fieldErrors.startTime = "Escribe la hora como 09:00.";
  }
  if (endMinute === null) {
    fieldErrors.endTime = "Escribe la hora como 18:00.";
  } else if (startMinute !== null && endMinute <= startMinute) {
    fieldErrors.endTime = "La hora de cierre debe ser después de la de inicio.";
  }
  const timeZone = String(input.timeZone ?? "").trim();
  if (!isValidTimeZone(timeZone)) {
    fieldErrors.timeZone =
      "Escribe una zona horaria válida, como America/Mexico_City.";
  }
  const tokens = String(input.holidays ?? "")
    .split(/[\s,;]+/)
    .filter((token) => token !== "");
  const bad = tokens.find((token) => parseLocalDate(token) === null);
  const holidays = [...new Set(tokens)].sort();
  if (bad !== undefined) {
    fieldErrors.holidays = `«${bad.slice(0, 20)}» no es una fecha válida. Usa AAAA-MM-DD.`;
  } else if (holidays.length > SLA_HOLIDAYS_MAX) {
    fieldErrors.holidays = "Puedes registrar hasta 60 días festivos.";
  }
  if (Object.keys(fieldErrors).length === 0) {
    const calendar: BusinessCalendar = {
      timeZone,
      workDays: [...workDays].map(Number),
      startMinute: startMinute!,
      endMinute: endMinute!,
      holidays,
    };
    const reachable = guaranteedBusinessMinutes(calendar);
    const longest = Math.max(...Object.values(minutes));
    let fits = longest <= reachable;
    if (fits) {
      try {
        addBusinessMinutes(new Date(), longest, calendar);
      } catch (error) {
        if (!(error instanceof NoBusinessTimeError)) throw error;
        fits = false;
      }
    }
    if (!fits) {
      const message = `Con este horario solo se pueden medir ${reachable.toLocaleString("es-MX")} minutos hábiles. Baja el tiempo o amplía el horario.`;
      for (const [field, value] of Object.entries(minutes)) {
        if (value > reachable) fieldErrors[field as SlaMinutesField] = message;
      }
      if (Object.keys(fieldErrors).length === 0) {
        fieldErrors.endTime = message;
      }
    }
  }
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return {
    ok: true,
    data: {
      name: name.data!,
      minutes,
      workDays,
      startMinute: startMinute!,
      endMinute: endMinute!,
      timeZone,
      holidays,
      contractual: input.contractual === true,
      makeDefault: input.makeDefault === true,
    },
  };
}

function templateColumns(data: ParsedTemplate) {
  return {
    name: data.name,
    p1FirstResponseMinutes: data.minutes.p1First,
    p1ResolutionMinutes: data.minutes.p1Resolution,
    p2FirstResponseMinutes: data.minutes.p2First,
    p2ResolutionMinutes: data.minutes.p2Resolution,
    p3FirstResponseMinutes: data.minutes.p3First,
    p3ResolutionMinutes: data.minutes.p3Resolution,
    p4FirstResponseMinutes: data.minutes.p4First,
    p4ResolutionMinutes: data.minutes.p4Resolution,
    workDays: data.workDays,
    startMinute: data.startMinute,
    endMinute: data.endMinute,
    timeZone: data.timeZone,
    holidays: data.holidays,
    contractual: data.contractual,
  };
}

async function nameTaken(
  client: Pick<Tx, "supportSlaTemplate">,
  name: string,
  exceptId: string | null,
): Promise<boolean> {
  const found = await client.supportSlaTemplate.findFirst({
    where: { name, ...(exceptId ? { NOT: { id: exceptId } } : {}) },
    select: { id: true },
  });
  return found !== null;
}

const NAME_TAKEN = { name: "Ya existe una plantilla con ese nombre." };

export async function saveSlaTemplate(
  viewerUserId: string,
  templateId: string | null,
  input: SlaTemplateInput,
): Promise<SlaTemplateResult> {
  const staff = await assertStaffPermission(
    viewerUserId,
    "console.sla.manage",
    {
      action: "sla.template",
    },
  );
  if (!staff) return { ok: false, formError: NO_PERMISSION };
  const parsed = parseTemplateInput(input);
  if (!parsed.ok) return parsed;
  const data = parsed.data;
  const wantedId = templateId ? String(templateId).slice(0, 36) : null;
  const trace = await requestTrace();
  try {
    return await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM support_sla_template ORDER BY id FOR UPDATE`;
      const existing = wantedId
        ? await tx.supportSlaTemplate.findUnique({
            where: { id: wantedId },
            select: { id: true, defaultKey: true },
          })
        : null;
      if (wantedId && !existing) reject("Esa plantilla no existe.");
      if (!existing) {
        const count = await tx.supportSlaTemplate.count();
        if (count >= SLA_TEMPLATES_MAX) {
          reject("Ya hay 100 plantillas. Edita una de las que existen.");
        }
      }
      if (await nameTaken(tx, data.name, wantedId)) {
        reject(undefined, NAME_TAKEN);
      }
      const id = existing?.id ?? newId();
      const becomesDefault = data.makeDefault && existing?.defaultKey !== 1;
      if (becomesDefault) {
        await tx.supportSlaTemplate.updateMany({
          where: { defaultKey: 1 },
          data: { defaultKey: null },
        });
      }
      if (existing) {
        await tx.supportSlaTemplate.update({
          where: { id },
          data: {
            ...templateColumns(data),
            ...(becomesDefault ? { defaultKey: 1 } : {}),
          },
        });
      } else {
        await tx.supportSlaTemplate.create({
          data: {
            id,
            ...templateColumns(data),
            defaultKey: becomesDefault ? 1 : null,
            createdByUserId: staff.userId,
          },
        });
      }
      const event = {
        actorUserId: staff.userId,
        actorRole: staff.role,
        outcome: "SUCCESS" as const,
        target: { type: "support_sla_template", id },
        correlationId: trace.correlationId,
        ipAddress: trace.ip,
        metadata: { plantilla: data.name },
      };
      await recordPlatformEvent(tx, {
        ...event,
        action: existing
          ? "console.sla_template_changed"
          : "console.sla_template_created",
      });
      if (becomesDefault) {
        await recordPlatformEvent(tx, {
          ...event,
          action: "console.sla_template_default",
        });
      }
      return { ok: true as const, templateId: id };
    }, LOCKING_TRANSACTION);
  } catch (error) {
    if (error instanceof SlaRejected) return error.result;
    if ((error as { code?: string } | null)?.code === "P2002") {
      return { ok: false, fieldErrors: NAME_TAKEN };
    }
    throw error;
  }
}

async function precheckTemplate(
  templateId: string | null,
  name: string,
): Promise<SlaFailure | null> {
  if (templateId) {
    const exists = await db.supportSlaTemplate.findUnique({
      where: { id: templateId },
      select: { id: true },
    });
    if (!exists) return { ok: false, formError: "Esa plantilla no existe." };
  } else if ((await db.supportSlaTemplate.count()) >= SLA_TEMPLATES_MAX) {
    return {
      ok: false,
      formError: "Ya hay 100 plantillas. Edita una de las que existen.",
    };
  }
  if (await nameTaken(db, name, templateId)) {
    return { ok: false, fieldErrors: NAME_TAKEN };
  }
  return null;
}

export async function saveSlaTemplateWithConfirmation(
  viewerUserId: string,
  templateId: string | null,
  input: SlaTemplateInput,
  confirmation: StaffConfirmation,
  headers: Headers,
): Promise<SlaTemplateResult | StepUpFailure> {
  if (!(await staffMay(viewerUserId, "console.sla.manage"))) {
    return saveSlaTemplate(viewerUserId, templateId, input);
  }
  const parsed = parseTemplateInput(input);
  if (!parsed.ok) return parsed;
  const wantedId = templateId ? String(templateId).slice(0, 36) : null;
  const refused = await precheckTemplate(wantedId, parsed.data.name);
  if (refused) return refused;
  const confirmed = await confirmStaffAction(
    viewerUserId,
    "console.sla.manage",
    confirmation,
    headers,
  );
  if (!confirmed.ok) {
    return {
      ok: false,
      stepUpError: confirmed.error,
      stepUpField: confirmed.field,
    };
  }
  return saveSlaTemplate(viewerUserId, templateId, input);
}

export type SlaTemplateView = {
  id: string;
  name: string;
  isDefault: boolean;
  contractual: boolean;
  targets: Record<
    SupportTicketPriority,
    { firstResponseMinutes: number; resolutionMinutes: number }
  >;
  workDays: number[];
  workDaysText: string;
  startTime: string;
  endTime: string;
  timeZone: string;
  holidays: string[];
  contracts: number;
  updatedAt: Date;
};

const TEMPLATE_SELECT = {
  id: true,
  name: true,
  p1FirstResponseMinutes: true,
  p1ResolutionMinutes: true,
  p2FirstResponseMinutes: true,
  p2ResolutionMinutes: true,
  p3FirstResponseMinutes: true,
  p3ResolutionMinutes: true,
  p4FirstResponseMinutes: true,
  p4ResolutionMinutes: true,
  workDays: true,
  startMinute: true,
  endMinute: true,
  timeZone: true,
  holidays: true,
  contractual: true,
  defaultKey: true,
  updatedAt: true,
} as const;

type TemplateRow = {
  id: string;
  name: string;
  p1FirstResponseMinutes: number;
  p1ResolutionMinutes: number;
  p2FirstResponseMinutes: number;
  p2ResolutionMinutes: number;
  p3FirstResponseMinutes: number;
  p3ResolutionMinutes: number;
  p4FirstResponseMinutes: number;
  p4ResolutionMinutes: number;
  workDays: string;
  startMinute: number;
  endMinute: number;
  timeZone: string;
  holidays: unknown;
  contractual: boolean;
  defaultKey: number | null;
  updatedAt: Date;
};

function holidaysOf(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter(
        (day): day is string =>
          typeof day === "string" && parseLocalDate(day) !== null,
      )
    : [];
}

function workDaysOf(text: string): number[] {
  return [...text].map(Number).filter((day) => day >= 1 && day <= 7);
}

function rulesOf(row: TemplateRow): SlaTemplateRules {
  const calendar: BusinessCalendar = {
    timeZone: isValidTimeZone(row.timeZone)
      ? row.timeZone
      : "America/Mexico_City",
    workDays: workDaysOf(row.workDays),
    startMinute: row.startMinute,
    endMinute: row.endMinute,
    holidays: holidaysOf(row.holidays),
  };
  return {
    calendar,
    targets: {
      P1: {
        firstResponseMinutes: row.p1FirstResponseMinutes,
        resolutionMinutes: row.p1ResolutionMinutes,
      },
      P2: {
        firstResponseMinutes: row.p2FirstResponseMinutes,
        resolutionMinutes: row.p2ResolutionMinutes,
      },
      P3: {
        firstResponseMinutes: row.p3FirstResponseMinutes,
        resolutionMinutes: row.p3ResolutionMinutes,
      },
      P4: {
        firstResponseMinutes: row.p4FirstResponseMinutes,
        resolutionMinutes: row.p4ResolutionMinutes,
      },
    },
  };
}

function viewOf(row: TemplateRow, contracts: number): SlaTemplateView {
  const rules = rulesOf(row);
  return {
    id: row.id,
    name: row.name,
    isDefault: row.defaultKey === 1,
    contractual: row.contractual,
    targets: rules.targets,
    workDays: [...rules.calendar.workDays],
    workDaysText: rules.calendar.workDays
      .map((day) => WEEKDAY_LABELS[day - 1])
      .join(", "),
    startTime: formatClock(row.startMinute),
    endTime: formatClock(row.endMinute),
    timeZone: rules.calendar.timeZone,
    holidays: [...rules.calendar.holidays],
    contracts,
    updatedAt: row.updatedAt,
  };
}

export async function listSlaTemplates(
  viewerUserId: string,
): Promise<SlaTemplateView[] | null> {
  if (!(await assertStaffPermission(viewerUserId, "console.sla.read"))) {
    return null;
  }
  const [rows, usage] = await Promise.all([
    db.supportSlaTemplate.findMany({
      orderBy: [{ defaultKey: "desc" }, { name: "asc" }, { id: "asc" }],
      take: SLA_TEMPLATES_MAX,
      select: TEMPLATE_SELECT,
    }),
    db.supportContract.groupBy({
      by: ["templateId"],
      _count: { _all: true },
    }),
  ]);
  const counts = new Map(usage.map((row) => [row.templateId, row._count._all]));
  return rows.map((row) => viewOf(row, counts.get(row.id) ?? 0));
}

export async function getSlaTemplate(
  viewerUserId: string,
  templateId: string,
): Promise<SlaTemplateView | null> {
  if (
    !(await assertStaffPermission(viewerUserId, "console.sla.read", {
      action: "sla.template.read",
    }))
  ) {
    return null;
  }
  const row = await db.supportSlaTemplate.findUnique({
    where: { id: String(templateId ?? "").slice(0, 36) },
    select: TEMPLATE_SELECT,
  });
  if (!row) return null;
  const contracts = await db.supportContract.count({
    where: { templateId: row.id },
  });
  return viewOf(row, contracts);
}

export type ContractField =
  "templateId" | "startsOn" | "endsOn" | "includedHours" | "notes";

export type ContractInput = {
  templateId: unknown;
  startsOn: unknown;
  endsOn: unknown;
  includedHours: unknown;
  notes: unknown;
};

export type ContractResult = { ok: true; contractId: string } | SlaFailure;

type ParsedContract = {
  templateId: string;
  startsOn: string;
  endsOn: string | null;
  includedHours: number | null;
  notes: string;
};

export function parseContractInput(
  input: ContractInput,
): { ok: true; data: ParsedContract } | SlaFailure {
  const fieldErrors: Partial<Record<ContractField, string>> = {};
  const templateId = String(input.templateId ?? "").slice(0, 36);
  if (templateId === "") fieldErrors.templateId = "Elige una plantilla.";
  const startsOn = parseLocalDate(String(input.startsOn ?? ""));
  if (!startsOn) fieldErrors.startsOn = "Elige el día en que empieza.";
  const endsText = String(input.endsOn ?? "").trim();
  const endsOn = endsText === "" ? null : parseLocalDate(endsText);
  if (endsText !== "" && !endsOn) {
    fieldErrors.endsOn = "Elige un día válido o déjalo vacío.";
  } else if (
    startsOn &&
    endsOn &&
    formatLocalDate(endsOn) < formatLocalDate(startsOn)
  ) {
    fieldErrors.endsOn = "El contrato no puede terminar antes de empezar.";
  }
  const hoursText = String(input.includedHours ?? "").trim();
  let includedHours: number | null = null;
  if (hoursText !== "") {
    const value = /^\d{1,4}$/.test(hoursText) ? Number(hoursText) : NaN;
    if (!Number.isInteger(value) || value < 1 || value > CONTRACT_HOURS_MAX) {
      fieldErrors.includedHours =
        "Escribe horas enteras de 1 a 1,000, o déjalo vacío.";
    } else {
      includedHours = value;
    }
  }
  const notes = oneLine(input.notes);
  if (notes.length > CONTRACT_NOTES_MAX) {
    fieldErrors.notes = "Las notas pueden tener hasta 500 caracteres.";
  }
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return {
    ok: true,
    data: {
      templateId,
      startsOn: formatLocalDate(startsOn!),
      endsOn: endsOn ? formatLocalDate(endsOn) : null,
      includedHours,
      notes,
    },
  };
}

function dayOf(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function dayText(value: Date): string {
  return value.toISOString().slice(0, 10);
}

type ContractSpan = { id: string; startsOn: Date; endsOn: Date | null };

function overlapping(
  contracts: ContractSpan[],
  data: ParsedContract,
  exceptId: string | null,
): ContractSpan | null {
  const end = data.endsOn ?? "9999-12-31";
  return (
    contracts.find(
      (contract) =>
        contract.id !== exceptId &&
        dayText(contract.startsOn) <= end &&
        data.startsOn <=
          (contract.endsOn ? dayText(contract.endsOn) : "9999-12-31"),
    ) ?? null
  );
}

function overlapMessage(contract: ContractSpan): string {
  const until = contract.endsOn
    ? `al ${dayText(contract.endsOn)}`
    : "sin fecha de término";
  return `Se encima con el contrato del ${dayText(contract.startsOn)} ${until}. Termina ese contrato antes o cambia las fechas.`;
}

async function precheckContract(
  organizationId: string,
  contractId: string | null,
  data: ParsedContract,
): Promise<SlaFailure | null> {
  const [company, template, contracts] = await Promise.all([
    db.organization.findUnique({
      where: { id: organizationId },
      select: { id: true },
    }),
    db.supportSlaTemplate.findUnique({
      where: { id: data.templateId },
      select: { id: true },
    }),
    forOrganization(organizationId).supportContract.findMany({
      take: CONTRACTS_PER_COMPANY_MAX,
      select: { id: true, startsOn: true, endsOn: true },
    }),
  ]);
  if (!company) return { ok: false, formError: "Esa empresa no existe." };
  if (!template) {
    return {
      ok: false,
      fieldErrors: { templateId: "Esa plantilla no existe." },
    };
  }
  if (contractId && !contracts.some((contract) => contract.id === contractId)) {
    return { ok: false, formError: "Ese contrato no existe." };
  }
  if (!contractId && contracts.length >= CONTRACTS_PER_COMPANY_MAX) {
    return {
      ok: false,
      formError: "Esta empresa ya tiene 200 contratos registrados.",
    };
  }
  const clash = overlapping(contracts, data, contractId);
  return clash
    ? { ok: false, fieldErrors: { startsOn: overlapMessage(clash) } }
    : null;
}

export async function saveSupportContract(
  viewerUserId: string,
  organizationId: string,
  contractId: string | null,
  input: ContractInput,
): Promise<ContractResult> {
  const companyId = String(organizationId ?? "").slice(0, 36);
  const staff = await assertStaffPermission(
    viewerUserId,
    "console.sla.manage",
    {
      organizationId: companyId,
      action: "sla.contract",
    },
  );
  if (!staff) return { ok: false, formError: NO_PERMISSION };
  const parsed = parseContractInput(input);
  if (!parsed.ok) return parsed;
  const data = parsed.data;
  const wantedId = contractId ? String(contractId).slice(0, 36) : null;
  const trace = await requestTrace();
  try {
    return await db.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        { id: string }[]
      >`SELECT id FROM organization WHERE id = ${companyId} FOR UPDATE`;
      if (locked.length === 0) reject("Esa empresa no existe.");
      const template = await tx.supportSlaTemplate.findUnique({
        where: { id: data.templateId },
        select: { id: true, name: true },
      });
      if (!template) {
        reject(undefined, { templateId: "Esa plantilla no existe." });
      }
      const contracts = await tx.supportContract.findMany({
        where: { organizationId: companyId },
        take: CONTRACTS_PER_COMPANY_MAX,
        select: { id: true, startsOn: true, endsOn: true },
      });
      if (wantedId && !contracts.some((contract) => contract.id === wantedId)) {
        reject("Ese contrato no existe.");
      }
      if (!wantedId && contracts.length >= CONTRACTS_PER_COMPANY_MAX) {
        reject("Esta empresa ya tiene 200 contratos registrados.");
      }
      const clash = overlapping(contracts, data, wantedId);
      if (clash) reject(undefined, { startsOn: overlapMessage(clash) });
      const id = wantedId ?? newId();
      const columns = {
        templateId: data.templateId,
        startsOn: dayOf(data.startsOn),
        endsOn: data.endsOn ? dayOf(data.endsOn) : null,
        includedHours: data.includedHours,
        notes: data.notes,
      };
      if (wantedId) {
        await tx.supportContract.update({
          where: { id: wantedId },
          data: columns,
        });
      } else {
        await tx.supportContract.create({
          data: {
            id,
            organizationId: companyId,
            createdByUserId: staff.userId,
            ...columns,
          },
        });
      }
      await recordPlatformEvent(tx, {
        actorUserId: staff.userId,
        actorRole: staff.role,
        action: "console.support_contract_saved",
        outcome: "SUCCESS",
        organizationId: companyId,
        target: { type: "support_contract", id },
        correlationId: trace.correlationId,
        ipAddress: trace.ip,
        metadata: {
          plantilla: template!.name,
          desde: data.startsOn,
          hasta: data.endsOn ?? "sin término",
          horasIncluidas: data.includedHours ?? "sin horas",
          nuevo: wantedId ? "no" : "sí",
        },
      });
      return { ok: true as const, contractId: id };
    }, LOCKING_TRANSACTION);
  } catch (error) {
    if (error instanceof SlaRejected) return error.result;
    throw error;
  }
}

export async function saveSupportContractWithConfirmation(
  viewerUserId: string,
  organizationId: string,
  contractId: string | null,
  input: ContractInput,
  confirmation: StaffConfirmation,
  headers: Headers,
): Promise<ContractResult | StepUpFailure> {
  const companyId = String(organizationId ?? "").slice(0, 36);
  const wantedId = contractId ? String(contractId).slice(0, 36) : null;
  if (!(await staffMay(viewerUserId, "console.sla.manage"))) {
    return saveSupportContract(viewerUserId, companyId, wantedId, input);
  }
  const parsed = parseContractInput(input);
  if (!parsed.ok) return parsed;
  const refused = await precheckContract(companyId, wantedId, parsed.data);
  if (refused) return refused;
  const confirmed = await confirmStaffAction(
    viewerUserId,
    "console.sla.manage",
    confirmation,
    headers,
    { organizationId: companyId },
  );
  if (!confirmed.ok) {
    return {
      ok: false,
      stepUpError: confirmed.error,
      stepUpField: confirmed.field,
    };
  }
  return saveSupportContract(viewerUserId, companyId, wantedId, input);
}

export type ContractView = {
  id: string;
  templateId: string;
  templateName: string;
  contractual: boolean;
  startsOn: string;
  endsOn: string | null;
  includedHours: number | null;
  notes: string;
  createdByName: string;
  createdAt: Date;
  current: boolean;
};

export type MonthUsage = {
  label: string;
  minutes: number;
  includedHours: number | null;
};

export type CompanySupportView = {
  timeZone: string;
  contracts: ContractView[];
  current: ContractView | null;
  templateWhenNone: { id: string; name: string; contractual: boolean } | null;
  months: MonthUsage[];
  templates: {
    id: string;
    name: string;
    contractual: boolean;
    isDefault: boolean;
  }[];
};

function contractOn<T extends { startsOn: string; endsOn: string | null }>(
  contracts: T[],
  day: string,
): T | null {
  return (
    contracts.find(
      (contract) =>
        contract.startsOn <= day &&
        (contract.endsOn === null || contract.endsOn >= day),
    ) ?? null
  );
}

function monthWindow(first: LocalDate, timeZone: string) {
  const next = new Date(Date.UTC(first.year, first.month, 1));
  const nextFirst: LocalDate = {
    year: next.getUTCFullYear(),
    month: next.getUTCMonth() + 1,
    day: 1,
  };
  return {
    from: zonedDateTimeToUtc(first, 0, timeZone),
    to: zonedDateTimeToUtc(nextFirst, 0, timeZone),
    lastDay: formatLocalDate(nextLocalDate(nextFirst, -1)),
  };
}

const MONTH_LABEL = new Intl.DateTimeFormat("es-MX", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export async function getCompanySupport(
  viewerUserId: string,
  organizationId: string,
  now: Date = new Date(),
): Promise<CompanySupportView | null> {
  const companyId = String(organizationId ?? "").slice(0, 36);
  if (
    !(await assertStaffPermission(viewerUserId, "console.sla.read", {
      organizationId: companyId,
      action: "sla.contract.read",
    }))
  ) {
    return null;
  }
  const company = await db.organization.findUnique({
    where: { id: companyId },
    select: { timeZone: true },
  });
  if (!company) return null;
  const timeZone = isValidTimeZone(company.timeZone)
    ? company.timeZone
    : "America/Mexico_City";
  const [rows, templates] = await Promise.all([
    forOrganization(companyId).supportContract.findMany({
      orderBy: [{ startsOn: "desc" }, { id: "desc" }],
      take: CONTRACTS_PER_COMPANY_MAX,
      select: {
        id: true,
        templateId: true,
        startsOn: true,
        endsOn: true,
        includedHours: true,
        notes: true,
        createdByUserId: true,
        createdAt: true,
        template: { select: { name: true, contractual: true } },
      },
    }),
    db.supportSlaTemplate.findMany({
      orderBy: [{ defaultKey: "desc" }, { name: "asc" }, { id: "asc" }],
      take: SLA_TEMPLATES_MAX,
      select: { id: true, name: true, contractual: true, defaultKey: true },
    }),
  ]);
  const names = await namesOf(rows.map((row) => row.createdByUserId));
  const today = localDateOf(now, timeZone);
  const todayText = formatLocalDate(today);
  const contracts: ContractView[] = rows.map((row) => {
    const startsOn = dayText(row.startsOn);
    const endsOn = row.endsOn ? dayText(row.endsOn) : null;
    return {
      id: row.id,
      templateId: row.templateId,
      templateName: row.template.name,
      contractual: row.template.contractual,
      startsOn,
      endsOn,
      includedHours: row.includedHours,
      notes: row.notes,
      createdByName: names.get(row.createdByUserId) ?? "Personal",
      createdAt: row.createdAt,
      current:
        startsOn <= todayText && (endsOn === null || endsOn >= todayText),
    };
  });
  const current = contracts.find((contract) => contract.current) ?? null;
  const fallback = templates.find((template) => template.defaultKey === 1);
  const thisMonth: LocalDate = { year: today.year, month: today.month, day: 1 };
  const previous = new Date(Date.UTC(today.year, today.month - 2, 1));
  const lastMonth: LocalDate = {
    year: previous.getUTCFullYear(),
    month: previous.getUTCMonth() + 1,
    day: 1,
  };
  const months: MonthUsage[] = [];
  for (const [first, reference] of [
    [thisMonth, todayText],
    [lastMonth, null],
  ] as const) {
    const window = monthWindow(first, timeZone);
    const sum = await forOrganization(
      companyId,
    ).supportTicketTimeEntry.aggregate({
      where: { createdAt: { gte: window.from, lt: window.to } },
      _sum: { minutes: true },
    });
    const contract = contractOn(contracts, reference ?? window.lastDay);
    months.push({
      label: MONTH_LABEL.format(
        new Date(Date.UTC(first.year, first.month - 1, 15)),
      ),
      minutes: sum._sum.minutes ?? 0,
      includedHours: contract?.includedHours ?? null,
    });
  }
  return {
    timeZone,
    contracts,
    current,
    templateWhenNone: fallback
      ? {
          id: fallback.id,
          name: fallback.name,
          contractual: fallback.contractual,
        }
      : null,
    months,
    templates: templates.map((template) => ({
      id: template.id,
      name: template.name,
      contractual: template.contractual,
      isDefault: template.defaultKey === 1,
    })),
  };
}

export type TicketForSla = {
  id: string;
  organizationId: string;
  priority: SupportTicketPriority;
  status: SupportTicketStatus;
  createdAt: Date;
  firstStaffResponseAt: Date | null;
  closedAt: Date | null;
};

type TicketSlaTemplate = {
  templateId: string;
  templateName: string;
  contractual: boolean;
};

export type TicketSlaView =
  | (TicketSla & TicketSlaTemplate & { unavailable: false })
  | (TicketSlaTemplate & { unavailable: true });

export type TicketSlaSummary = {
  state: SlaClockState;
  label: string;
  dueAt: Date | null;
};

export async function measureTickets(
  tickets: TicketForSla[],
  now: Date = new Date(),
): Promise<Map<string, TicketSlaView | null>> {
  const result = new Map<string, TicketSlaView | null>();
  if (tickets.length === 0) return result;
  const companyIds = [
    ...new Set(tickets.map((ticket) => ticket.organizationId)),
  ];
  const [templates, contracts, companies, history] = await Promise.all([
    db.supportSlaTemplate.findMany({
      take: SLA_TEMPLATES_MAX,
      select: TEMPLATE_SELECT,
    }),
    db.supportContract.findMany({
      where: { organizationId: { in: companyIds } },
      select: {
        organizationId: true,
        templateId: true,
        startsOn: true,
        endsOn: true,
      },
    }),
    db.organization.findMany({
      where: { id: { in: companyIds } },
      select: { id: true, timeZone: true },
    }),
    db.supportTicketStatusChange.findMany({
      where: { ticketId: { in: tickets.map((ticket) => ticket.id) } },
      orderBy: [{ changedAt: "asc" }, { id: "asc" }],
      select: { ticketId: true, toStatus: true, changedAt: true },
    }),
  ]);
  const byTemplate = new Map(
    templates.map((row) => [row.id, { row, rules: rulesOf(row) }]),
  );
  const fallback = templates.find((row) => row.defaultKey === 1)?.id ?? null;
  const zones = new Map(
    companies.map((company) => [
      company.id,
      isValidTimeZone(company.timeZone)
        ? company.timeZone
        : "America/Mexico_City",
    ]),
  );
  const contractsOf = new Map<
    string,
    { templateId: string; startsOn: string; endsOn: string | null }[]
  >();
  for (const contract of contracts) {
    const list = contractsOf.get(contract.organizationId) ?? [];
    list.push({
      templateId: contract.templateId,
      startsOn: dayText(contract.startsOn),
      endsOn: contract.endsOn ? dayText(contract.endsOn) : null,
    });
    contractsOf.set(contract.organizationId, list);
  }
  const changesOf = new Map<
    string,
    { toStatus: SupportTicketStatus; changedAt: Date }[]
  >();
  for (const change of history) {
    const list = changesOf.get(change.ticketId) ?? [];
    list.push({ toStatus: change.toStatus, changedAt: change.changedAt });
    changesOf.set(change.ticketId, list);
  }
  for (const ticket of tickets) {
    const zone = zones.get(ticket.organizationId) ?? "America/Mexico_City";
    const opened = formatLocalDate(localDateOf(ticket.createdAt, zone));
    const contract = contractOn(
      contractsOf.get(ticket.organizationId) ?? [],
      opened,
    );
    const template = byTemplate.get(contract?.templateId ?? fallback ?? "");
    if (!template) {
      result.set(ticket.id, null);
      continue;
    }
    const meta = {
      templateId: template.row.id,
      templateName: template.row.name,
      contractual: template.row.contractual,
    };
    try {
      const sla = ticketSla(
        { ...ticket, history: changesOf.get(ticket.id) ?? [] },
        template.rules,
        now,
      );
      result.set(ticket.id, { ...sla, ...meta, unavailable: false });
    } catch (error) {
      if (!(error instanceof NoBusinessTimeError)) throw error;
      log.warn("support.sla_unmeasurable", {
        ticketId: ticket.id,
        templateId: template.row.id,
      });
      result.set(ticket.id, { ...meta, unavailable: true });
    }
  }
  return result;
}

export function summarize(sla: TicketSlaView | null): TicketSlaSummary | null {
  if (!sla) return null;
  if (sla.unavailable) {
    return {
      state: "unknown",
      label: SLA_CLOCK_STATE_LABELS.unknown,
      dueAt: null,
    };
  }
  const running = [sla.firstResponse, sla.resolution]
    .filter((clock) => clock.stoppedAt === null && clock.dueAt !== null)
    .filter((clock) => clock.state === sla.overall)
    .sort((a, b) => a.dueAt!.getTime() - b.dueAt!.getTime());
  return {
    state: sla.overall,
    label: SLA_CLOCK_STATE_LABELS[sla.overall],
    dueAt: running[0]?.dueAt ?? null,
  };
}
