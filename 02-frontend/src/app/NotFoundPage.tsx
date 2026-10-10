import { Link } from 'react-router-dom';
import { FileQuestion } from 'lucide-react';
import { EmptyState } from '@/shared/ui';

export default function NotFoundPage() {
  return (
    <div className="flex flex-1 items-center justify-center">
      <EmptyState
        icon={<FileQuestion size={24} />}
        title="Sahifa topilmadi"
        description="So'ralgan manzil mavjud emas yoki ko'chirilgan."
        action={<Link className="btn btn--primary btn--md" to="/"><span>Boshqaruv paneliga qaytish</span></Link>}
      />
    </div>
  );
}
