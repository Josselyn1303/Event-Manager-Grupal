import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { EventsService } from './events.service';
import { CreateEventDto } from './dto/create-event.dto';

@Controller('events')
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Post()
  registerEvent(@Body() dto: CreateEventDto) {
    return this.eventsService.registerEvent(dto);
  }

  /**
   * MANTENIMIENTO PERFECTIVO:
   * ahora acepta limit/offset/source/entity para no traer toda la BD.
   * Ejemplo: GET /events?limit=20&offset=0&source=crud-canciones
   */
  @Get()
  findAll(
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
    @Query('source') source?: string,
    @Query('entity') entity?: string,
  ) {
    return this.eventsService.findAll({ limit, offset, source, entity });
  }

  @Get('source/:source')
  findBySource(
    @Param('source') source: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.eventsService.findBySource(source, limit, offset);
  }

  @Get('entity/:entity')
  findByEntity(
    @Param('entity') entity: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.eventsService.findByEntity(entity, limit, offset);
  }
}
