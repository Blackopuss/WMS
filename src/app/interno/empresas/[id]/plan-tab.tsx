import Link from "next/link";

import { formatDate, formatDecimal } from "@/lib";
import { moduleRegistry } from "@/modules/registry";
import {
  PROPOSED_TIERS,
  type CompanyPlan,
  type ManualPaymentRow,
} from "@/platform/billing";
import type { StaffContext } from "@/platform/staff";

import {
  provisionAction,
  recordPaymentAction,
  reversePaymentAction,
} from "./actions";
import { PaymentForm, ReversePaymentForm } from "./payment-form";
import { ProvisionForm } from "./provision-form";

export function PlanTab({
  staff,
  company,
  payments,
}: {
  staff: StaffContext;
  company: CompanyPlan;
  payments: ManualPaymentRow[];
}) {
  const seesPayments = staff.can("console.payment.read");
  return (
    <>
      {!seesPayments ? null : company.isDemo ? (
        <p className="text-sm text-muted-foreground">
          Es una empresa de demostración: no recibe pagos.{" "}
          <Link
            href={`/interno/demostraciones/${company.id}`}
            className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4 sm:min-h-0"
          >
            Ver la demostración
          </Link>
        </p>
      ) : (
        staff.can("console.payment.record") && (
          <PaymentForm action={recordPaymentAction.bind(null, company.id)} />
        )
      )}

      {seesPayments && (
        <section
          aria-labelledby="pagos"
          className="rounded-xl border bg-card p-4 sm:p-5"
        >
          <h2 id="pagos" className="font-medium">
            Pagos registrados
          </h2>
          {payments.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">
              Todavía no hay pagos registrados.
            </p>
          ) : (
            <ul className="mt-3 divide-y">
              {payments.map((payment) => (
                <li key={payment.id} className="py-3 first:pt-0 last:pb-0">
                  <p className="font-medium [overflow-wrap:anywhere]">
                    {payment.kind === "PAYMENT"
                      ? `$${formatDecimal(payment.amount, { minScale: 2 })} MXN · ${payment.months} ${payment.months === 1 ? "mes" : "meses"} · ${payment.reference}`
                      : `Anulación de $${formatDecimal(payment.amount, { minScale: 2 })} MXN · ${payment.months} ${payment.months === 1 ? "mes" : "meses"} menos`}
                    {payment.reversed && (
                      <span className="ml-2 text-sm font-normal text-muted-foreground">
                        (anulado)
                      </span>
                    )}
                  </p>
                  <p className="text-sm [overflow-wrap:anywhere] text-muted-foreground">
                    {payment.kind === "PAYMENT"
                      ? `Pagado el ${formatDate(payment.paidOn, "UTC")}`
                      : "Anulado"}
                    {` · registró ${payment.recordedBy} el ${formatDate(payment.createdAt)} · vigencia hasta el ${formatDate(payment.validUntilAfter)}`}
                  </p>
                  {payment.notes && (
                    <p className="text-sm [overflow-wrap:anywhere]">
                      {payment.notes}
                    </p>
                  )}
                  {payment.kind === "PAYMENT" &&
                    !payment.reversed &&
                    staff.can("console.payment.reverse") && (
                      <ReversePaymentForm
                        id={payment.id}
                        action={reversePaymentAction.bind(
                          null,
                          company.id,
                          payment.id,
                        )}
                      />
                    )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {staff.can("console.plan.manage") && (
        <ProvisionForm
          action={provisionAction.bind(null, company.id)}
          modules={moduleRegistry.available.map((m) => ({
            id: m.id,
            name: m.name,
            required: m.required,
            needs: moduleRegistry.dependenciesOf(m.id).map((d) => d.name),
          }))}
          tiers={PROPOSED_TIERS.map((tier) => ({ ...tier }))}
          current={{
            productLimit: company.productLimit,
            users: company.users,
            facilities: company.facilities,
            storageGb: company.storageGb,
            modules: company.modules,
            validUntil: company.validUntil
              ? company.validUntil.toISOString()
              : null,
          }}
        />
      )}
    </>
  );
}
