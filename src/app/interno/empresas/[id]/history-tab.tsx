import { History } from "lucide-react";

import { EmptyState } from "@/components/states";
import { formatDateTime } from "@/lib";
import { describeAuditAction, describePlatformAction } from "@/platform/audit";
import {
  COMPANY_HISTORY_LIMIT,
  type CompanyHistoryEntry,
} from "@/platform/billing";
import { STAFF_ROLE_LABELS, isStaffRole } from "@/platform/staff";

const OUTCOME: Record<CompanyHistoryEntry["outcome"], string> = {
  SUCCESS: "",
  DENIED: " · sin permiso",
  FAILED: " · confirmación fallida",
};

function whoOf(entry: CompanyHistoryEntry): string {
  if (entry.who === "system") return "El sistema";
  if (entry.who === "company") return "Alguien de la empresa";
  return entry.staffRole && isStaffRole(entry.staffRole)
    ? `Personal de plataforma (${STAFF_ROLE_LABELS[entry.staffRole]})`
    : "Personal de plataforma";
}

export function HistoryTab({ entries }: { entries: CompanyHistoryEntry[] }) {
  if (entries.length === 0) {
    return (
      <EmptyState
        icon={History}
        title="Sin historial administrativo"
        description="Aquí aparecen los cambios de plan, módulos, ajustes, soporte y configuración."
      />
    );
  }
  return (
    <section aria-label="Historial" className="rounded-xl border bg-card">
      <ul className="divide-y">
        {entries.map((entry) => (
          <li
            key={`${entry.source}-${entry.id}`}
            className="space-y-1 p-4 sm:px-5"
          >
            <p className="font-medium [overflow-wrap:anywhere]">
              {entry.source === "platform"
                ? describePlatformAction(entry.action)
                : describeAuditAction(entry.action)}
              {OUTCOME[entry.outcome]}
            </p>
            <p className="text-sm text-muted-foreground">
              {formatDateTime(entry.at)} · {whoOf(entry)}
            </p>
            {entry.reason && (
              <p className="text-sm [overflow-wrap:anywhere]">{entry.reason}</p>
            )}
          </li>
        ))}
      </ul>
      {entries.length >= COMPANY_HISTORY_LIMIT && (
        <p className="border-t p-4 text-sm text-muted-foreground sm:px-5">
          Se muestran los {COMPANY_HISTORY_LIMIT} más recientes.
        </p>
      )}
    </section>
  );
}
