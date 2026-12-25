using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace SimiMobBackend.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class CoursePlatform : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "duration_minutes",
                table: "lessons",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "module_id",
                table: "lessons",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "youtube_id",
                table: "lessons",
                type: "character varying(11)",
                maxLength: 11,
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "last_active_at",
                table: "enrollments",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "last_lesson_id",
                table: "enrollments",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "description",
                table: "courses",
                type: "character varying(4000)",
                maxLength: 4000,
                nullable: false,
                defaultValue: "");

            migrationBuilder.CreateTable(
                name: "lesson_progress",
                columns: table => new
                {
                    user_id = table.Column<int>(type: "integer", nullable: false),
                    lesson_id = table.Column<int>(type: "integer", nullable: false),
                    completed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_lesson_progress", x => new { x.user_id, x.lesson_id });
                    table.ForeignKey(
                        name: "fk_lesson_progress_lessons_lesson_id",
                        column: x => x.lesson_id,
                        principalTable: "lessons",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_lesson_progress_users_user_id",
                        column: x => x.user_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "modules",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    course_slug = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    position = table.Column<int>(type: "integer", nullable: false),
                    title = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_modules", x => x.id);
                    table.ForeignKey(
                        name: "fk_modules_courses_course_slug",
                        column: x => x.course_slug,
                        principalTable: "courses",
                        principalColumn: "slug",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_lessons_module_id_position",
                table: "lessons",
                columns: new[] { "module_id", "position" });

            migrationBuilder.CreateIndex(
                name: "ix_enrollments_last_lesson_id",
                table: "enrollments",
                column: "last_lesson_id");

            migrationBuilder.CreateIndex(
                name: "ix_lesson_progress_lesson_id",
                table: "lesson_progress",
                column: "lesson_id");

            migrationBuilder.CreateIndex(
                name: "ix_modules_course_slug_position",
                table: "modules",
                columns: new[] { "course_slug", "position" });

            // Lessons that already exist (before modules were introduced) go into one module per course.
            migrationBuilder.Sql("INSERT INTO modules (course_slug, \"position\", title) SELECT DISTINCT course_slug, 1, 'Contenido' FROM lessons;");
            migrationBuilder.Sql("UPDATE lessons SET module_id = m.id FROM modules m WHERE m.course_slug = lessons.course_slug;");

            migrationBuilder.AddForeignKey(
                name: "fk_enrollments_lessons_last_lesson_id",
                table: "enrollments",
                column: "last_lesson_id",
                principalTable: "lessons",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "fk_lessons_modules_module_id",
                table: "lessons",
                column: "module_id",
                principalTable: "modules",
                principalColumn: "id",
                onDelete: ReferentialAction.Cascade);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "fk_enrollments_lessons_last_lesson_id",
                table: "enrollments");

            migrationBuilder.DropForeignKey(
                name: "fk_lessons_modules_module_id",
                table: "lessons");

            migrationBuilder.DropTable(
                name: "lesson_progress");

            migrationBuilder.DropTable(
                name: "modules");

            migrationBuilder.DropIndex(
                name: "ix_lessons_module_id_position",
                table: "lessons");

            migrationBuilder.DropIndex(
                name: "ix_enrollments_last_lesson_id",
                table: "enrollments");

            migrationBuilder.DropColumn(
                name: "duration_minutes",
                table: "lessons");

            migrationBuilder.DropColumn(
                name: "module_id",
                table: "lessons");

            migrationBuilder.DropColumn(
                name: "youtube_id",
                table: "lessons");

            migrationBuilder.DropColumn(
                name: "last_active_at",
                table: "enrollments");

            migrationBuilder.DropColumn(
                name: "last_lesson_id",
                table: "enrollments");

            migrationBuilder.DropColumn(
                name: "description",
                table: "courses");
        }
    }
}
