import { Controller, Get } from '@nestjs/common';
import { fechaUtcIso } from '../../common/fecha-utc';

@Controller('health')
export class HealthController {
  @Get()
  check() {
    // Incidencia preventiva: siempre responde ok sin verificar conectividad real
    // MANTENIMIENTO ADAPTATIVO: el timestamp ahora sale en ISO 8601 UTC
    return { status: 'ok', timestamp: fechaUtcIso() };
  }
}
