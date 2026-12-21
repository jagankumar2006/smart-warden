import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ShieldCheck, ArrowLeft, Users } from 'lucide-react';
import CollegeBranding from '../../components/ui/CollegeBranding';

const Register = () => {
  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-dark-bg flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-md w-full glass-card p-8 space-y-6 text-center"
      >
        <div className="w-14 h-14 mx-auto bg-primary-600 rounded-xl flex items-center justify-center shadow-sm">
          <ShieldCheck size={28} className="text-white" />
        </div>

        <div className="space-y-2">
          <h2 className="text-2xl font-bold text-zinc-900 dark:text-white">Account Provisioning</h2>
          <CollegeBranding centered />
        </div>

        <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200 dark:border-dark-border text-left text-sm space-y-2.5 text-zinc-600 dark:text-zinc-300">
          <p className="font-semibold text-zinc-900 dark:text-white flex items-center gap-2">
            <Users size={16} className="text-primary-600" />
            Self-registration is disabled
          </p>
          <p className="text-xs leading-relaxed">
            Accounts are strictly provisioned according to institutional hierarchy:
          </p>
          <ul className="text-xs space-y-1 list-disc list-inside text-zinc-500 dark:text-zinc-400">
            <li><strong>Students:</strong> Created by your Class Mentor</li>
            <li><strong>Mentors:</strong> Created by your Department HOD</li>
            <li><strong>HOD, Warden &amp; Security:</strong> Created by System Admin</li>
          </ul>
        </div>

        <Link to="/login" className="btn-primary w-full py-2.5 inline-flex items-center justify-center gap-2 text-sm">
          <ArrowLeft size={16} /> Return to Sign In
        </Link>
      </motion.div>
    </div>
  );
};

export default Register;
