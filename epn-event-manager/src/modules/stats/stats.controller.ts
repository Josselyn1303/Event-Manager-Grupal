import { Controller, Get } from '@nestjs/common';
import { EventsService } from '../events/events.service';

@Controller('stats')
export class StatsController {
  constructor(private readonly eventsService: EventsService) {}

  @Get()
  getStats() {
    return this.eventsService.getStats();
  }

  /** MANTENIMIENTO PERFECTIVO: reporte nuevo con métricas de negocio. */
  @Get('dashboard')
  getDashboard() {
    return this.eventsService.getDashboardReport();
  }
}
