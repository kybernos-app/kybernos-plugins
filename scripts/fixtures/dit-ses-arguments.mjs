// Says its arguments and its process id (test-plateforme.mjs).
process.stdout.write(JSON.stringify(process.argv.slice(2)) + ' ' + process.pid)
