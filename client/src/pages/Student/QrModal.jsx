import { motion, AnimatePresence } from 'framer-motion';
import { X, QrCode, ShieldCheck } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';

const QrModal = ({ isOpen, onClose, pass }) => {
  if (!pass) return null;

  // Tamper-resistant payload: only pass ID & HMAC-signed token; details are fetched from backend
  const qrPayload = JSON.stringify({
    id: pass.id,
    token: pass.qr_token,
  });

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4 bg-black/50 backdrop-blur-sm">
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            className="bg-white dark:bg-dark-card w-full max-w-sm rounded-xl shadow-2xl overflow-hidden border border-zinc-200 dark:border-dark-border"
          >
            <div className="flex justify-between items-center p-5 border-b border-zinc-100 dark:border-dark-border">
              <h2 className="text-lg font-bold dark:text-white flex items-center">
                <QrCode className="mr-2 text-primary-600" size={20} /> E-Gate Pass
              </h2>
              <button
                onClick={onClose}
                className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-6 flex flex-col items-center text-center space-y-5">
              <div className="bg-white p-4 rounded-xl shadow-inner border border-zinc-200">
                <QRCodeSVG
                  value={qrPayload}
                  size={210}
                  level="H"
                  includeMargin={false}
                  fgColor="#000000"
                  bgColor="#FFFFFF"
                />
              </div>

              <div className="w-full space-y-2 bg-zinc-50 dark:bg-zinc-900/50 p-4 rounded-xl text-left text-xs border border-zinc-200 dark:border-dark-border">
                <div className="flex justify-between">
                  <span className="text-zinc-500">Pass ID</span>
                  <span className="font-mono font-semibold text-zinc-900 dark:text-white">
                    {pass.id.split('-')[0].toUpperCase()}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Out Time</span>
                  <span className="font-medium text-zinc-900 dark:text-zinc-200">
                    {new Date(pass.out_date).toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Expected In</span>
                  <span className="font-medium text-zinc-900 dark:text-zinc-200">
                    {new Date(pass.return_date).toLocaleString()}
                  </span>
                </div>
                <div className="pt-2 border-t border-zinc-200 dark:border-dark-border flex items-center gap-1.5 text-primary-600 dark:text-primary-400">
                  <ShieldCheck size={14} />
                  <span>Server-verified cryptographic token</span>
                </div>
              </div>
            </div>

            <div className="p-5 border-t border-zinc-100 dark:border-dark-border bg-zinc-50 dark:bg-zinc-900/30">
              <button onClick={onClose} className="btn-primary w-full py-2.5">
                Done
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default QrModal;
