import { toMillis } from '@/lib/helpers/listSort';
import type { MobileExportColumn } from '@/lib/services/MobileExportService';

/** What each admin list puts in its Excel, CSV or document export, as in the website's exports. */
const asDateTime = (value: unknown): string => (typeof value === 'number' && value > 0 ? new Date(value).toLocaleString() : '');
const asDate = (value: unknown): string => (typeof value === 'number' && value > 0 ? new Date(value).toLocaleDateString() : '');
const asYesNo = (value: unknown): string => (value === true ? 'Yes' : 'No');

export const REPORT_EXPORT_COLUMNS: MobileExportColumn[] = [
	{ header: 'Severity', key: 'severity' },
	{ header: 'Content Type', key: 'contentType' },
	{ header: 'Reason', key: 'reason' },
	{ header: 'Reporter', key: 'reporterName' },
	{ header: 'Status', key: 'status' },
	{ header: 'Details', key: 'description' },
	{ header: 'Reported At', key: 'createdAtMs', format: asDateTime },
];

export const PRODUCT_EXPORT_COLUMNS: MobileExportColumn[] = [
	{ header: 'Product Title', key: 'title' },
	{ header: 'Price', key: 'metricLabel', format: (value) => (typeof value === 'string' ? value : '') },
	{ header: 'Category', key: 'category' },
	{ header: 'Status', key: 'status' },
	{ header: 'Condition', key: 'condition' },
	{ header: 'Location', key: 'location' },
	{ header: 'Seller', key: 'sellerName' },
	{ header: 'Created At', key: 'createdAtMs', format: asDate },
];

export const USER_EXPORT_COLUMNS: MobileExportColumn[] = [
	{ header: 'ID', key: 'id' },
	{ header: 'First Name', key: 'firstName' },
	{ header: 'Last Name', key: 'lastName' },
	{ header: 'Username', key: 'userName' },
	{ header: 'Email', key: 'email' },
	{ header: 'Role', key: 'role' },
	{ header: 'Status', key: 'accountStatus', format: (value, row) => (row.archived === true ? 'archived' : String(value ?? '')) },
	{ header: 'Verified', key: 'isAuthenticated', format: asYesNo },
	{ header: 'Email Verified', key: 'emailVerified', format: asYesNo },
	{ header: 'Country', key: 'country' },
	{ header: 'Created At', key: 'createdAtMs', format: asDate },
];

export const TESTER_EXPORT_COLUMNS: MobileExportColumn[] = [
	{ header: 'Kind', key: 'kind' },
	{ header: 'Name', key: 'name' },
	{ header: 'Email', key: 'email' },
	{ header: 'Status', key: 'status' },
	{ header: 'Source', key: 'source' },
	{ header: 'Reviewer', key: 'reviewer' },
	{ header: 'Date', key: 'createdAtMs', format: asDate },
];

export const PAGE_ACCESS_EXPORT_COLUMNS: MobileExportColumn[] = [
	{ header: 'Page Name', key: 'pageName' },
	{ header: 'Path', key: 'route' },
	{ header: 'Status', key: 'status' },
	{ header: 'In navigation', key: 'showInNavigation', format: asYesNo },
	{ header: 'Description', key: 'description' },
	{ header: 'Last Updated', key: 'updatedAt', format: (value) => asDateTime(toMillis(value)) },
];
