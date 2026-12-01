import type { CompanyConfiguration } from "@/platform/billing";

export function ConfigTab({
  configuration,
  approvalLabels,
}: {
  configuration: CompanyConfiguration;
  approvalLabels: Record<string, string>;
}) {
  const areas = [...new Set(configuration.settings.map((s) => s.area))];
  const counts: [string, string][] = [
    ["Almacenes activos", String(configuration.facilities)],
    ["Campos personalizados", String(configuration.customFields)],
    [
      "Automatizaciones",
      `${configuration.automations.active} encendidas de ${configuration.automations.total}`,
    ],
    ["Terminales con PIN", String(configuration.terminals)],
    ["Llaves de la API vigentes", String(configuration.apiKeys)],
    ["Destinos de webhooks", String(configuration.webhooks)],
  ];
  return (
    <>
      <section
        aria-labelledby="configuracion-general"
        className="rounded-xl border bg-card p-4 sm:p-5"
      >
        <h2 id="configuracion-general" className="font-medium">
          General
        </h2>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          {counts.map(([term, value]) => (
            <div key={term}>
              <dt className="text-sm text-muted-foreground">{term}</dt>
              <dd className="font-medium">{value}</dd>
            </div>
          ))}
          <div className="sm:col-span-2">
            <dt className="text-sm text-muted-foreground">
              Reglas de aprobación encendidas
            </dt>
            <dd className="font-medium [overflow-wrap:anywhere]">
              {configuration.approvalRulesOn.length === 0
                ? "Ninguna"
                : configuration.approvalRulesOn
                    .map((key) => approvalLabels[key] ?? key)
                    .join(", ")}
            </dd>
          </div>
        </dl>
      </section>
      <section
        aria-labelledby="configuracion-operacion"
        className="rounded-xl border bg-card"
      >
        <h2
          id="configuracion-operacion"
          className="border-b p-4 font-medium sm:px-5"
        >
          Ajustes de operación
        </h2>
        {configuration.settings.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground sm:px-5">
            No hay ajustes para sus módulos.
          </p>
        ) : (
          areas.map((area) => (
            <div key={area} className="border-b last:border-b-0">
              <h3 className="px-4 pt-4 text-sm font-medium text-muted-foreground sm:px-5">
                {area}
              </h3>
              <dl className="divide-y">
                {configuration.settings
                  .filter((setting) => setting.area === area)
                  .map((setting) => (
                    <div
                      key={setting.key}
                      className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3 sm:px-5"
                    >
                      <dt>{setting.label}</dt>
                      <dd className="font-medium">
                        {setting.valueLabel}
                        {setting.isDefault && (
                          <span className="ml-2 text-sm font-normal text-muted-foreground">
                            (por omisión)
                          </span>
                        )}
                      </dd>
                    </div>
                  ))}
              </dl>
            </div>
          ))
        )}
      </section>
      <p className="text-sm text-muted-foreground">
        Solo lectura. Nunca se muestran secretos, llaves, direcciones de
        webhooks ni datos de las personas de la empresa.
      </p>
    </>
  );
}
