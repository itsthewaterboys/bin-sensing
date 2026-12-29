import Link from 'next/link'
import { Page } from './parts'
export default function NotFound() { return <Page title="We couldn’t find that"><p>It may not exist, or your sign-in may not include it. <Link href="/">Go to your buildings</Link></p></Page> }
