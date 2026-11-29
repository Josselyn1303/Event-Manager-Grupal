import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreateEventDto } from './dto/create-event.dto';
import { CreateEventEntity } from '../../database/entities/create-event.entity';
import { UpdateEventEntity } from '../../database/entities/update-event.entity';
import { DeleteEventEntity } from '../../database/entities/delete-event.entity';
import { QueryEventEntity } from '../../database/entities/query-event.entity';
import { fechaUtcIso } from '../../common/fecha-utc';

export type EventTableName =
  | 'create_events'
  | 'update_events'
  | 'delete_events'
  | 'query_events';

export interface EventRecord {
  id: number;
  source: string | null;
  entity: string | null;
  action: string | null;
  title: string | null;
  description: string | null;
  payload: string | null;
  occurredAt: string | null;
  _table: EventTableName;
}

export interface FindAllOptions {
  limit?: number | string;
  offset?: number | string;
  source?: string;
  entity?: string;
}

interface GroupedResult {
  label: string;
  total: number;
}

interface DailyResult {
  day: string;
  total: number;
}

@Injectable()
export class EventsService {
  constructor(
    @InjectRepository(CreateEventEntity)
    private readonly createRepo: Repository<CreateEventEntity>,
    @InjectRepository(UpdateEventEntity)
    private readonly updateRepo: Repository<UpdateEventEntity>,
    @InjectRepository(DeleteEventEntity)
    private readonly deleteRepo: Repository<DeleteEventEntity>,
    @InjectRepository(QueryEventEntity)
    private readonly queryRepo: Repository<QueryEventEntity>,
  ) {}

  /**
   * MANTENIMIENTO PERFECTIVO
   * Une las cuatro tablas una sola vez en la base de datos con UNION ALL.
   * Así el filtro, el orden y la paginación los hace SQLite, no Node.js.
   */
  private readonly ALL_EVENTS_CTE = `
    WITH all_events AS (
      SELECT id, source, entity, action, title, description, payload,
             recorded_at AS occurredAt, 'create_events' AS _table
      FROM create_events
      UNION ALL
      SELECT id, source, entity, action, title, description, payload,
             timestamp AS occurredAt, 'update_events' AS _table
      FROM update_events
      UNION ALL
      SELECT id, source, entity, action, title, NULL AS description, payload,
             "createdAt" AS occurredAt, 'delete_events' AS _table
      FROM delete_events
      UNION ALL
      SELECT id, source, entity, action, title, description, payload,
             event_date AS occurredAt, 'query_events' AS _table
      FROM query_events
    )
  `;

  async registerEvent(
    dto: CreateEventDto,
  ): Promise<{ ok: boolean; recordedAt?: string }> {
    const action = (dto.action ?? '').toUpperCase();
    const payloadStr = JSON.stringify(dto.payload ?? {});
    // MANTENIMIENTO ADAPTATIVO (compañera): ISO 8601 UTC.
    const fechaRegistro = fechaUtcIso();

    if (action === 'CREATE') {
      const ev = this.createRepo.create({
        source: dto.source,
        entity: dto.entity,
        action: dto.action,
        title: dto.title,
        description: dto.description,
        payload: payloadStr,
        recorded_at: fechaRegistro,
      });
      await this.createRepo.save(ev);
      return { ok: true, recordedAt: fechaRegistro };
    }

    if (action === 'UPDATE') {
      const ev = this.updateRepo.create({
        source: dto.source,
        entity: dto.entity,
        action: dto.action,
        title: dto.title,
        description: dto.description,
        payload: payloadStr,
        timestamp: fechaRegistro,
      });
      await this.updateRepo.save(ev);
      return { ok: true, recordedAt: fechaRegistro };
    }

    // MANTENIMIENTO CORRECTIVO (compañera): persistencia DELETE corregida.
    if (action === 'DELETE') {
      const ev = this.deleteRepo.create({
        source: dto.source,
        entity: dto.entity,
        action: dto.action,
        title: dto.title,
        payload: payloadStr,
        createdAt: fechaRegistro,
      });
      await this.deleteRepo.save(ev);
      return { ok: true, recordedAt: fechaRegistro };
    }

    if (action === 'QUERY') {
      const ev = this.queryRepo.create({
        source: dto.source,
        entity: dto.entity,
        action: dto.action,
        title: dto.title,
        description: dto.description,
        payload: payloadStr,
        event_date: fechaRegistro,
      });
      await this.queryRepo.save(ev);
      return { ok: true, recordedAt: fechaRegistro };
    }

    return { ok: false };
  }

  /** Convierte límites raros o faltantes a valores seguros para SQLite. */
  private normalizePaging(limit?: number | string, offset?: number | string) {
    const parsedLimit = Number(limit ?? 100);
    const parsedOffset = Number(offset ?? 0);

    const safeLimit = Number.isFinite(parsedLimit)
      ? Math.trunc(parsedLimit)
      : 100;
    const safeOffset = Number.isFinite(parsedOffset)
      ? Math.trunc(parsedOffset)
      : 0;

    return {
      limit: Math.min(Math.max(safeLimit, 1), 200),
      offset: Math.max(safeOffset, 0),
    };
  }

  /**
   * ANTES: 4 consultas secuenciales + merge en memoria + sort con localeCompare.
   * DESPUÉS: 1 consulta SQL con filtro, orden y LIMITE en la BD.
   */
  async findAll(options: FindAllOptions = {}): Promise<EventRecord[]> {
    const { limit, offset } = this.normalizePaging(
      options.limit,
      options.offset,
    );

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (options.source) {
      conditions.push('source = ?');
      params.push(options.source);
    }
    if (options.entity) {
      conditions.push('entity = ?');
      params.push(options.entity);
    }

    const whereSql = conditions.length
      ? `WHERE ${conditions.join(' AND ')}`
      : '';

    const sql = `
      ${this.ALL_EVENTS_CTE}
      SELECT id, source, entity, action, title, description, payload,
             occurredAt, _table
      FROM all_events
      ${whereSql}
      ORDER BY occurredAt DESC, id DESC, _table ASC
      LIMIT ? OFFSET ?
    `;

    return this.createRepo.manager.query(sql, [
      ...params,
      limit,
      offset,
    ]) as Promise<EventRecord[]>;
  }

  async findBySource(
    source: string,
    limit?: number | string,
    offset?: number | string,
  ): Promise<EventRecord[]> {
    return this.findAll({ source, limit, offset });
  }

  async findByEntity(
    entity: string,
    limit?: number | string,
    offset?: number | string,
  ): Promise<EventRecord[]> {
    return this.findAll({ entity, limit, offset });
  }

  /**
   * ANTES: 4 count() secuenciales y el total ignoraba query_events.
   * DESPUÉS: 4 count() en paralelo + total correcto de las 4 tablas.
   */
  async getStats(): Promise<{
    create: number;
    update: number;
    delete: number;
    query: number;
    total: number;
  }> {
    const [create, update, deleted, query] = await Promise.all([
      this.createRepo.count(),
      this.updateRepo.count(),
      this.deleteRepo.count(),
      this.queryRepo.count(),
    ]);

    return {
      create,
      update,
      delete: deleted,
      query,
      total: create + update + deleted + query,
    };
  }

  private async groupBy(
    column: 'action' | 'source' | 'entity',
  ): Promise<GroupedResult[]> {
    const sql = `
      ${this.ALL_EVENTS_CTE}
      SELECT COALESCE(${column}, '(sin dato)') AS label, COUNT(*) AS total
      FROM all_events
      GROUP BY label
      ORDER BY total DESC, label ASC
    `;
    return this.createRepo.manager.query(sql) as Promise<GroupedResult[]>;
  }

  private async byDay(): Promise<DailyResult[]> {
    const sql = `
      ${this.ALL_EVENTS_CTE}
      SELECT substr(occurredAt, 1, 10) AS day, COUNT(*) AS total
      FROM all_events
      WHERE occurredAt IS NOT NULL AND occurredAt <> ''
      GROUP BY day
      ORDER BY day DESC
      LIMIT 30
    `;
    return this.createRepo.manager.query(sql) as Promise<DailyResult[]>;
  }

  /** Nuevo reporte de valor agregado para el dashboard de sustentación. */
  async getDashboardReport(): Promise<object> {
    const [totals, byAction, bySource, byEntity, byDay, latestEvents] =
      await Promise.all([
        this.getStats(),
        this.groupBy('action'),
        this.groupBy('source'),
        this.groupBy('entity'),
        this.byDay(),
        this.findAll({ limit: 1 }),
      ]);

    return {
      generatedAt: fechaUtcIso(),
      totals,
      byAction,
      bySource,
      byEntity,
      byDay,
      latestEvent: latestEvents[0] ?? null,
    };
  }
}
