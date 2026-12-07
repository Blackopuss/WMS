import "server-only";

import { forOrganization } from "@/server";

import { OPEN_TASK_STATUSES } from "./task-states";

function counted(count: number, one: string, many: string) {
  return count === 1 ? one : many.replace("{n}", String(count));
}

export async function warehouseOpenWork(
  organizationId: string,
): Promise<string[]> {
  const client = forOrganization(organizationId);
  const [transfers, drafts, packing, waves, putaway, replenish, counts] =
    await Promise.all([
      client.facilityTransfer.count({ where: { status: "SENT" } }),
      client.facilityTransfer.count({ where: { status: "DRAFT" } }),
      client.outboundOrder.count({ where: { status: "PACKING" } }),
      client.pickWave.count({ where: { status: "OPEN" } }),
      client.warehouseTask.count({
        where: { kind: "PUTAWAY", status: { in: [...OPEN_TASK_STATUSES] } },
      }),
      client.warehouseTask.count({
        where: { kind: "REPLENISH", status: { in: [...OPEN_TASK_STATUSES] } },
      }),
      client.stockCount.count({
        where: { status: "OPEN", programId: { not: null } },
      }),
    ]);
  const notes: string[] = [];
  if (transfers > 0) {
    notes.push(
      counted(
        transfers,
        "1 traslado entre almacenes va en camino: se podrá recibir o resolver en su destino.",
        "{n} traslados entre almacenes van en camino: se podrán recibir o resolver en su destino.",
      ),
    );
  }
  if (drafts > 0) {
    notes.push(
      counted(
        drafts,
        "1 traslado está en borrador: no se podrá enviar, solo cancelar.",
        "{n} traslados están en borrador: no se podrán enviar, solo cancelar.",
      ),
    );
  }
  if (packing > 0) {
    notes.push(
      counted(
        packing,
        "1 pedido se está empacando: se podrá terminar de empacar.",
        "{n} pedidos se están empacando: se podrán terminar de empacar.",
      ),
    );
  }
  if (waves > 0) {
    notes.push(
      counted(
        waves,
        "1 ola de surtido está abierta: sus tareas se podrán terminar.",
        "{n} olas de surtido están abiertas: sus tareas se podrán terminar.",
      ),
    );
  }
  if (putaway > 0) {
    notes.push(
      counted(
        putaway,
        "1 tarea de acomodo está sin terminar: se podrá entregar o cancelar.",
        "{n} tareas de acomodo están sin terminar: se podrán entregar o cancelar.",
      ),
    );
  }
  if (replenish > 0) {
    notes.push(
      counted(
        replenish,
        "1 tarea de reposición está sin terminar: se podrá entregar o cancelar.",
        "{n} tareas de reposición están sin terminar: se podrán entregar o cancelar.",
      ),
    );
  }
  if (counts > 0) {
    notes.push(
      counted(
        counts,
        "1 conteo programado está sin aplicar: se podrá capturar y aplicar.",
        "{n} conteos programados están sin aplicar: se podrán capturar y aplicar.",
      ),
    );
  }
  return notes;
}
