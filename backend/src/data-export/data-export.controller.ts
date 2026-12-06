import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import type { AuthUser } from '../auth/auth.dto';
import { CurrentUser } from '../auth/auth.guard';
import { Clock } from '../common/clock';
import {
  CsvQueryDto,
  ImportQueryDto,
  type ImportPreviewResponse,
  type ImportResultResponse,
} from './data-export.dto';
import { DataExportService } from './data-export.service';
import { CSV_FILE_NAMES } from './export-csv';
import type { ExportDocument } from './export-format';

const attachment = (name: string) => `attachment; filename="${name}"`;

/**
 * Einstellungen › Meine Daten (docs/data-export.md). The import's body is
 * the export file itself, as JSON; mode and token travel in the query.
 */
@Controller()
export class DataExportController {
  constructor(
    private readonly dataExport: DataExportService,
    private readonly clock: Clock,
  ) {}

  @Get('export')
  async exportAll(
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ExportDocument> {
    const document = await this.dataExport.exportAll(user.id);
    res.setHeader(
      'Content-Disposition',
      attachment(`habit-tracker-${this.clock.today()}.json`),
    );
    return document;
  }

  @Get('export/csv')
  async exportCsv(
    @CurrentUser() user: AuthUser,
    @Query() query: CsvQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    const csv = await this.dataExport.exportCsv(user.id, query.table);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      attachment(`${CSV_FILE_NAMES[query.table]}-${this.clock.today()}.csv`),
    );
    return csv;
  }

  @Post('import/preview')
  @HttpCode(200)
  preview(
    @CurrentUser() user: AuthUser,
    @Query() query: ImportQueryDto,
    @Body() file: unknown,
  ): Promise<ImportPreviewResponse> {
    return this.dataExport.preview(user.id, query.mode, file);
  }

  @Post('import')
  @HttpCode(200)
  import(
    @CurrentUser() user: AuthUser,
    @Query() query: ImportQueryDto,
    @Body() file: unknown,
  ): Promise<ImportResultResponse> {
    return this.dataExport.import(user.id, query.mode, query.token, file);
  }
}
