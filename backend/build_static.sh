#!/bin/bash

# Exit on error
set -e

# 1. Build the React app
echo "Building React app..."
cd ../frontend
# Absolute asset paths: with relative ones, opening /invite/<token> or /exercises/<id> directly loads no JS
PUBLIC_URL=/ npm run build

# 2. Copy build output to backend/static (remove old files first)
echo "Copying build output to backend/static..."
mkdir -p ../backend/static
cd ../backend/static
rm -rf ./*

cd ../../frontend/build
cp -r . ../../backend/static/

# 3. Move static/* up one level and remove the empty static dir
cd ../../backend/static
if [ -d "static" ]; then
  echo "Moving static/* up one level..."
  mv static/* .
  rmdir static
fi

# Files from frontend/public are served under /static/ (-i.bak works with macOS and Linux sed)
sed -i.bak -E 's#"/(manifest\.json|favicon\.ico|logo[0-9]*\.png)"#"/static/\1"#g' index.html
rm index.html.bak

echo "Done! Static files are ready in backend/static/"