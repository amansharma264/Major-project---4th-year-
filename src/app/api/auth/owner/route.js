import { cloud } from '@/lib/cloud';
export function POST(request) {
  return cloud(request, 'owner');
}
