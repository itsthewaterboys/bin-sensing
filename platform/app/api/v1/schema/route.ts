import { jsonSchema } from '@/server/message'
export const GET = () => Response.json(jsonSchema())
