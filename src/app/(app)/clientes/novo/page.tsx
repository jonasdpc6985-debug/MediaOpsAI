import { requireUser } from "@/lib/auth";
import { Card, PageHeader } from "@/components/ui";
import { ClientForm } from "@/components/client-form";
export default async function NewClient() {
  await requireUser();
  return (<><PageHeader title="Novo cliente" /><Card><ClientForm /></Card></>);
}
