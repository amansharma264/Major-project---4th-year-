import { cloud } from '@/lib/cloud';
export function GET(request) {
  return cloud(request, 'backup');
}
export function POST(request) {
  return cloud(request, 'backup');
}
