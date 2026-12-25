using Microsoft.EntityFrameworkCore;
using SimiMobBackend.Api.Entities;

namespace SimiMobBackend.Api.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<Session> Sessions => Set<Session>();
    public DbSet<PasswordReset> PasswordResets => Set<PasswordReset>();
    public DbSet<Course> Courses => Set<Course>();
    public DbSet<CourseModule> Modules => Set<CourseModule>();
    public DbSet<Lesson> Lessons => Set<Lesson>();
    public DbSet<LessonProgress> Progress => Set<LessonProgress>();
    public DbSet<LessonNote> Notes => Set<LessonNote>();
    public DbSet<StoredFile> Files => Set<StoredFile>();
    public DbSet<Enrollment> Enrollments => Set<Enrollment>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.Entity<User>(e =>
        {
            e.ToTable("users", t => t.HasCheckConstraint("ck_users_role", "role IN ('student','admin')"));
            e.HasKey(x => x.Id);
            e.Property(x => x.Email).HasMaxLength(254).IsRequired();
            e.HasIndex(x => x.Email).IsUnique();
            e.Property(x => x.Name).HasMaxLength(80).IsRequired();
            e.Property(x => x.PasswordHash).IsRequired();
            e.Property(x => x.Role).HasMaxLength(10).IsRequired();
            e.Property(x => x.AvatarFile).HasMaxLength(60);
        });

        model.Entity<Session>(e =>
        {
            e.ToTable("sessions");
            e.HasKey(x => x.TokenHash);
            e.Property(x => x.TokenHash).HasMaxLength(64);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(x => x.UserId);
            e.HasIndex(x => x.ExpiresAt);
        });

        model.Entity<PasswordReset>(e =>
        {
            e.ToTable("password_resets");
            e.HasKey(x => x.TokenHash);
            e.Property(x => x.TokenHash).HasMaxLength(64);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(x => x.UserId);
        });

        model.Entity<Course>(e =>
        {
            e.ToTable("courses", t => t.HasCheckConstraint("ck_courses_level", "level IN ('inicial','intermedio','avanzado')"));
            e.HasKey(x => x.Slug);
            e.Property(x => x.Slug).HasMaxLength(60);
            e.Property(x => x.Title).HasMaxLength(120).IsRequired();
            e.Property(x => x.Summary).HasMaxLength(600).IsRequired();
            e.Property(x => x.Description).HasMaxLength(4000).IsRequired().HasDefaultValue("");
            e.Property(x => x.Level).HasMaxLength(12).IsRequired();
            e.Property(x => x.Area).HasMaxLength(20).IsRequired().HasDefaultValue(CourseAreas.Backend);
            e.Property(x => x.Outcome).HasMaxLength(300).IsRequired().HasDefaultValue("");
            e.Property(x => x.Audience).HasMaxLength(300).IsRequired().HasDefaultValue("");
            e.Property(x => x.Requirements).HasMaxLength(1500).IsRequired().HasDefaultValue("");
            e.Property(x => x.PriceAmount).HasPrecision(10, 2);
            e.Property(x => x.PriceCurrency).HasMaxLength(3).IsRequired().HasDefaultValue("USD");
        });

        model.Entity<LessonNote>(e =>
        {
            e.ToTable("lesson_notes");
            e.HasKey(x => new { x.UserId, x.LessonId });
            e.Property(x => x.Body).HasMaxLength(4000).IsRequired();
            e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<Lesson>().WithMany().HasForeignKey(x => x.LessonId).OnDelete(DeleteBehavior.Cascade);
        });

        model.Entity<CourseModule>(e =>
        {
            e.ToTable("modules");
            e.HasKey(x => x.Id);
            e.Property(x => x.CourseSlug).HasMaxLength(60);
            e.Property(x => x.Title).HasMaxLength(120).IsRequired();
            e.HasOne<Course>().WithMany(c => c.Modules).HasForeignKey(x => x.CourseSlug).OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(x => new { x.CourseSlug, x.Position });
        });

        model.Entity<LessonProgress>(e =>
        {
            e.ToTable("lesson_progress");
            e.HasKey(x => new { x.UserId, x.LessonId });
            e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<Lesson>().WithMany().HasForeignKey(x => x.LessonId).OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(x => x.LessonId);
        });

        model.Entity<CourseModule>(e =>
        {
            e.ToTable("modules");
            e.HasKey(x => x.Id);
            e.Property(x => x.CourseSlug).HasMaxLength(60);
            e.Property(x => x.Title).HasMaxLength(120).IsRequired();
            e.HasOne<Course>().WithMany(c => c.Modules).HasForeignKey(x => x.CourseSlug).OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(x => new { x.CourseSlug, x.Position });
        });

        model.Entity<LessonProgress>(e =>
        {
            e.ToTable("lesson_progress");
            e.HasKey(x => new { x.UserId, x.LessonId });
            e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<Lesson>().WithMany().HasForeignKey(x => x.LessonId).OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(x => x.LessonId);
        });

        model.Entity<Lesson>(e =>
        {
            e.ToTable("lessons");
            e.HasKey(x => x.Id);
            e.Property(x => x.CourseSlug).HasMaxLength(60);
            e.Property(x => x.Title).HasMaxLength(140).IsRequired();
            e.Property(x => x.Body).HasMaxLength(8000).IsRequired();
            e.Property(x => x.VideoUrl).HasMaxLength(300);
            e.Property(x => x.YoutubeId).HasMaxLength(11);
            e.HasOne<CourseModule>().WithMany(m => m.Lessons).HasForeignKey(x => x.ModuleId).OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(x => new { x.ModuleId, x.Position });
            e.HasOne<Course>().WithMany(c => c.Lessons).HasForeignKey(x => x.CourseSlug).OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(x => new { x.CourseSlug, x.Position });
        });

        model.Entity<StoredFile>(e =>
        {
            e.ToTable("files", t => t.HasCheckConstraint("ck_files_kind", "kind IN ('cover','resource')"));
            e.HasKey(x => x.Id);
            e.Property(x => x.CourseSlug).HasMaxLength(60);
            e.Property(x => x.Kind).HasMaxLength(10).IsRequired();
            e.Property(x => x.OriginalName).HasMaxLength(120).IsRequired();
            e.Property(x => x.Mime).HasMaxLength(60).IsRequired();
            e.Property(x => x.StoredName).HasMaxLength(60).IsRequired();
            e.HasOne<Course>().WithMany().HasForeignKey(x => x.CourseSlug).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<Lesson>().WithMany().HasForeignKey(x => x.LessonId).OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(x => x.CourseSlug);
        });

        model.Entity<Enrollment>(e =>
        {
            e.ToTable("enrollments", t => t.HasCheckConstraint("ck_enrollments_status", "status IN ('pending','active')"));
            e.HasKey(x => new { x.UserId, x.CourseSlug });
            e.Property(x => x.CourseSlug).HasMaxLength(60);
            e.Property(x => x.Status).HasMaxLength(10).IsRequired();
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<Course>().WithMany().HasForeignKey(x => x.CourseSlug).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<Lesson>().WithMany().HasForeignKey(x => x.LastLessonId).OnDelete(DeleteBehavior.SetNull);
        });
    }
}
