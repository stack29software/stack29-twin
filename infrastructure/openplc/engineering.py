"""Bootstrap the local engineer before OpenPLC accepts any HTTPS connections."""
from pathlib import Path

from webserver.app import app_restapi, db, run_https
from webserver.restapi import User

with app_restapi.app_context():
    db.create_all()
    if User.query.first() is None:
        password = Path("/run/secrets/engineer").read_text().strip()
        if len(password) < 24:
            raise RuntimeError("Missing local OpenPLC credential")
        admin = User(username="stack29", role="admin")
        admin.set_password(password)
        db.session.add(admin)
        db.session.commit()

run_https()
