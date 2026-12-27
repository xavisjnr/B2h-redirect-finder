
import { requireOwner } from '../../../../../lib/admin';

export async function PATCH(request, { params }) {
  const { sql, user, error } = await requireOwner();

  if (error) return error;

  try {
    const targetId = Number(params.id);

    if (!Number.isSafeInteger(targetId) || targetId < 1) {
      return Response.json(
        { error: 'Invalid user ID' },
        { status: 400 }
      );
    }

    const { active } = await request.json();

    if (typeof active !== 'boolean') {
      return Response.json(
        { error: 'Active must be true or false' },
        { status: 400 }
      );
    }

    if (String(targetId) === String(user.id)) {
      return Response.json(
        { error: 'You cannot deactivate your own account' },
        { status: 400 }
      );
    }

    const updated = await sql`
      UPDATE users
      SET active = ${active}
      WHERE id = ${targetId}
        AND role = 'user'
      RETURNING id, username, active
    `;

    if (!updated.length) {
      return Response.json(
        { error: 'Public user not found' },
        { status: 404 }
      );
    }

    return Response.json({
      success: true,
      user: updated[0]
    });
  } catch (error) {
    console.error('User update error:', error);

    return Response.json(
      { error: 'Unable to update user' },
      { status: 500 }
    );
  }
}

export async function DELETE(request, { params }) {
  const { sql, user, error } = await requireOwner();

  if (error) return error;

  try {
    const targetId = Number(params.id);

    if (!Number.isSafeInteger(targetId) || targetId < 1) {
      return Response.json(
        { error: 'Invalid user ID' },
        { status: 400 }
      );
    }

    if (String(targetId) === String(user.id)) {
      return Response.json(
        { error: 'You cannot delete your own account' },
        { status: 400 }
      );
    }

    const deleted = await sql`
      DELETE FROM users
      WHERE id = ${targetId}
        AND role = 'user'
      RETURNING id, username
    `;

    if (!deleted.length) {
      return Response.json(
        { error: 'Public user not found' },
        { status: 404 }
      );
    }

    return Response.json({
      success: true,
      deleted: deleted[0]
    });
  } catch (error) {
    console.error('User deletion error:', error);

    return Response.json(
      { error: 'Unable to delete user' },
      { status: 500 }
    );
  }
}
