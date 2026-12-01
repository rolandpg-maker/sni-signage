// Sets the admin password. Run on the screen box: npm run set-password
// Restart the service afterwards: sudo systemctl restart sni-signage
const readline = require('readline');
const store = require('../lib/store');
const auth = require('../lib/auth');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
rl.question('New admin password (at least 8 characters): ', password => {
  rl.close();
  if (!password || password.length < 8) {
    console.error('Too short, nothing changed.');
    process.exit(1);
  }
  store.db().auth.passwordHash = auth.hashPassword(password);
  store.save();
  console.log('Password saved. Now run: sudo systemctl restart sni-signage');
});
