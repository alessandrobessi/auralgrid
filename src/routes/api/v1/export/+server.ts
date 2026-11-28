import { UTF8_BOM } from '#lib/core/export/csv.js';
import { localDateOf } from '#lib/core/time/zoned.js';
import { app } from '#lib/server/app.js';
import { handleApi } from '#lib/server/http/responses.js';
import { invalid } from '#lib/server/services/errors.js';
import { parseExportFilters } from '#lib/server/services/export.js';
import type { RequestHandler } from './$types';

/**
 * Downloads the user's data (AG-036): `?format=csv` (attempts; optional `from`, `to`,
 * `category`) or `?format=json` (versioned full export). Read-only.
 */
export const GET: RequestHandler = (event) =>
	handleApi(event, () => {
		const { exports, settings } = app();
		const userId = event.locals.userId;
		const { timezone } = settings.getSettings(userId);
		const format = event.url.searchParams.get('format');
		const stamp = localDateOf(Date.now(), timezone);
		const headers = (type: string, name: string) => ({
			'content-type': type,
			'content-disposition': `attachment; filename="${name}"`,
			'cache-control': 'no-store'
		});
		if (format === 'csv') {
			const filters = parseExportFilters(event.url.searchParams);
			const csv = exports.attemptsCsv(userId, timezone, filters);
			return new Response(UTF8_BOM + csv, {
				headers: headers('text/csv; charset=utf-8', `auralgrid-attempts-${stamp}.csv`)
			});
		}
		if (format === 'json') {
			const body = JSON.stringify(exports.json(userId), null, 2);
			return new Response(body, {
				headers: headers('application/json; charset=utf-8', `auralgrid-export-${stamp}.json`)
			});
		}
		throw invalid('"format" must be csv or json');
	});
