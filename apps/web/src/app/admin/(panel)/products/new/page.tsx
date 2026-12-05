import { ProductEditor } from '@/components/admin/product-editor';

export const metadata = { title: 'New product' };

export default function Page() {
  return <ProductEditor id={null} />;
}
