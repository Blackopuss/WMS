import { Users } from "lucide-react";

import { EmptyState, PageContainer, PageHeader } from "@/components/states";
import { formatDate } from "@/lib";
import {
  STAFF_PERMISSIONS,
  STAFF_ROLES,
  STAFF_ROLE_LABELS,
  STAFF_ROLE_PERMISSIONS,
  listStaff,
  requireStaff,
} from "@/platform/staff";

/**
 * The platform staff and what each role may do (WMS-105, ADR 0096).
 * Read-only on purpose: roles change only from the command line, so nobody
 * can raise their own privileges from the application.
 */
export default async function PersonalInternoPage() {
  const staff = await requireStaff("console.staff.read");
  const people = await listStaff(staff.userId);

  return (
    <PageContainer>
      <title>Personal · Consola interna</title>
      <PageHeader
        title="Personal"
        description="Los roles se asignan desde la línea de comandos del servidor: almacen staff role <correo> <rol>."
      />
      {people.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Sin personal"
          description="Agrega personal con almacen staff add <correo> <rol>."
        />
      ) : (
        <section aria-label="Personal" className="rounded-xl border bg-card">
          <ul className="divide-y">
            {people.map((person) => (
              <li key={person.userId} className="p-4 sm:px-5">
                <p className="font-medium [overflow-wrap:anywhere]">
                  {person.name} · {person.email}
                </p>
                <p className="text-sm text-muted-foreground">
                  {STAFF_ROLE_LABELS[person.role]} ·{" "}
                  {person.disabledAt
                    ? `retirado el ${formatDate(person.disabledAt)}`
                    : `desde el ${formatDate(person.createdAt)}`}
                  {person.mfaEnabled
                    ? ""
                    : " · sin dos pasos (no puede entrar)"}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="roles" className="rounded-xl border bg-card">
        <h2 id="roles" className="border-b p-4 font-medium sm:px-5">
          Qué hace cada rol
        </h2>
        <ul className="divide-y">
          {STAFF_ROLES.map((role) => (
            <li key={role} className="p-4 sm:px-5">
              <p className="font-medium">{STAFF_ROLE_LABELS[role]}</p>
              <p className="text-sm text-muted-foreground">
                {STAFF_ROLE_PERMISSIONS[role]
                  .map((permission) => STAFF_PERMISSIONS[permission])
                  .join(" · ")}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </PageContainer>
  );
}
